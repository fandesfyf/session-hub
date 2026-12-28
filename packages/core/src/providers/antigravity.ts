import { readdir, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { homedir } from "node:os";
import type {
  FileChangeRecord,
  NormalizedSession,
  NormalizedTurn,
  SessionId,
  ToolCallRecord,
} from "../types.js";
import {
  type JsonlStreamStats,
  type ProviderAdapter,
  type ProviderParseResult,
} from "./base.js";
import { buildAntigravityResumeCommand } from "./resume-commands.js";
import { calculateCost } from "../services/pricing.js";
import { safeParseJson, streamJsonlLines } from "./streamLines.js";

export const ANTIGRAVITY_PARSER_VERSION = "1.1.7";

const TRANSCRIPT_SUFFIX =
  ".system_generated/logs/transcript_full.jsonl";

export interface AntigravityParseStats {
  skippedLines: number;
  totalLines: number;
}

export interface AntigravityParseResult {
  session: NormalizedSession;
  turns: NormalizedTurn[];
  stats: AntigravityParseStats;
}

export interface AntigravityAdapter {
  readonly id: "antigravity";
  readonly parserVersion: string;
  readonly defaultRoots: string[];
  discoverAntigravityFiles: (roots?: string[]) => Promise<string[]>;
  parseAntigravityFile: (filePath: string) => Promise<AntigravityParseResult>;
}

function computeAntigravityTotalCost(
  turns: NormalizedTurn[],
  session: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    modelsUsed: Set<string>;
  },
): number {
  let total = 0;
  let attributedIn = 0;
  let attributedOut = 0;
  let attributedCache = 0;

  for (const turn of turns) {
    const model = turn.model ?? turn.assistant?.model;
    const inTok = turn.inputTokens ?? 0;
    const outTok = turn.outputTokens ?? 0;
    const cache = turn.cacheReadTokens ?? 0;
    if (!model || (inTok === 0 && outTok === 0 && cache === 0)) {
      continue;
    }
    total += calculateCost(model, {
      inputTokens: inTok,
      outputTokens: outTok,
      cacheReadTokens: cache,
    }).totalUsd;
    attributedIn += inTok;
    attributedOut += outTok;
    attributedCache += cache;
  }

  const remIn = session.inputTokens - attributedIn;
  const remOut = session.outputTokens - attributedOut;
  const remCache = session.cacheReadTokens - attributedCache;
  if (remIn > 0 || remOut > 0 || remCache > 0) {
    const fallbackModel =
      session.modelsUsed.size > 0
        ? [...session.modelsUsed][0]!
        : "gemini-2.5-pro";
    total += calculateCost(fallbackModel, {
      inputTokens: Math.max(0, remIn),
      outputTokens: Math.max(0, remOut),
      cacheReadTokens: Math.max(0, remCache),
    }).totalUsd;
  }

  return Math.round(total * 1e6) / 1e6;
}

function defaultAntigravityRoots(): string[] {
  const gemini = join(homedir(), ".gemini");
  return [
    join(gemini, "antigravity", "brain"),
    join(gemini, "antigravity-cli", "brain"),
  ];
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

function stripUserRequestWrapper(content: string): string {
  const match = content.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
  return (match?.[1] ?? content).trim();
}

function titleFromText(text: string, fallback: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  if (!oneLine) return fallback;
  return oneLine.length > 120 ? `${oneLine.slice(0, 117)}...` : oneLine;
}

function stripQuotedPath(value: string): string {
  return value.replace(/^["']|["']$/g, "").trim();
}

function isUnderAntigravityBrain(path: string): boolean {
  const n = path.replace(/\\/g, "/");
  return (
    n.includes("/.gemini/antigravity/") ||
    n.includes("/.gemini/antigravity-cli/")
  );
}

function isAbsolutePath(path: string): boolean {
  return path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path);
}

/** Collect workspace directory hints from antigravity tool call args. */
export function collectAntigravityWorkspaceHints(
  raw: unknown,
  vote: (dir: string) => void,
): void {
  if (!Array.isArray(raw)) return;
  for (const item of raw) {
    const rec = asRecord(item);
    if (!rec) continue;
    const args = asRecord(rec.args ?? rec.arguments);
    if (!args) continue;
    const cwdRaw = args.cwd ?? args.Cwd ?? args.working_directory;
    if (typeof cwdRaw === "string" && cwdRaw.trim()) {
      vote(stripQuotedPath(cwdRaw));
    }
    for (const key of ["Path", "path", "file_path"]) {
      const p = args[key];
      if (typeof p !== "string" || !p.trim()) continue;
      const abs = stripQuotedPath(p);
      if (!isAbsolutePath(abs)) continue;
      vote(dirname(abs));
    }
    const cmd = args.CommandLine ?? args.commandLine ?? args.command;
    if (typeof cmd === "string") {
      const cleaned = stripQuotedPath(cmd);
      for (const match of cleaned.matchAll(
        /\/(?:home|Users|tmp)\/[^\s'"`;|&<>]+/g,
      )) {
        const segment = match[0]!;
        vote(segment.includes(".") ? dirname(segment) : segment);
      }
    }
  }
}

function isNoiseWorkspaceDir(dir: string): boolean {
  const n = dir.replace(/\\/g, "/");
  return (
    /(?:^|\/)\.(?:agents|cursor|claude|codex|gemini|memory)(?:\/|$)/.test(n) ||
    /(?:^|\/)tmp(?:\/|$)/.test(n)
  );
}

export function pickAntigravityWorkspace(
  votes: Map<string, number>,
  fallback = homedir(),
): string {
  let best = "";
  let bestScore = 0;
  for (const [dir, score] of votes) {
    const n = dir.replace(/\\/g, "/").replace(/\/+$/, "");
    if (!n || isUnderAntigravityBrain(n) || isNoiseWorkspaceDir(n)) continue;
    if (
      score > bestScore ||
      (score === bestScore && n.length > best.length)
    ) {
      best = n;
      bestScore = score;
    }
  }
  return best || fallback;
}

function toolCallsFromAntigravity(
  raw: unknown,
): ToolCallRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: ToolCallRecord[] = [];
  for (const item of raw) {
    const rec = asRecord(item);
    if (!rec) continue;
    const name =
      (typeof rec.name === "string" && rec.name) || "tool";
    const args = rec.args ?? rec.arguments;
    const argumentsJson =
      args !== undefined ? JSON.stringify(args) : undefined;
    out.push({
      name,
      argumentsJson,
      summaryLine: `${name}(${argumentsJson?.slice(0, 100) ?? ""})`,
    });
  }
  return out;
}

function fileChangesFromAntigravityTools(
  tools: ToolCallRecord[],
  turnIndex: number,
  timestamp?: string,
): FileChangeRecord[] {
  const readLike = new Set(["read_file", "read"]);
  const writeLike = new Set(["write_file", "Write", "edit_file", "Edit"]);
  const changes: FileChangeRecord[] = [];
  for (const tool of tools) {
    if (!tool.argumentsJson) continue;
    if (readLike.has(tool.name)) {
      continue;
    }
    if (!writeLike.has(tool.name)) {
      continue;
    }
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(tool.argumentsJson) as Record<string, unknown>;
    } catch {
      continue;
    }
    const filePath =
      (typeof args.Path === "string" && args.Path) ||
      (typeof args.path === "string" && args.path) ||
      (typeof args.file_path === "string" && args.file_path) ||
      "";
    if (!filePath) continue;
    const operation: FileChangeRecord["operation"] = "edit";
    changes.push({
      filePath,
      operation,
      additions: 0,
      deletions: 0,
      timestamp,
      turnIndex,
    });
  }
  return changes;
}

async function walkBrainTranscripts(
  brainRoot: string,
  out: string[],
): Promise<void> {
  let brains;
  try {
    brains = await readdir(brainRoot, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of brains) {
    if (!ent.isDirectory()) continue;
    const transcript = join(brainRoot, ent.name, TRANSCRIPT_SUFFIX);
    try {
      const st = await stat(transcript);
      if (st.isFile()) out.push(transcript);
    } catch {
      // missing transcript
    }
  }
}

export async function discoverAntigravityFiles(
  roots?: string[],
): Promise<string[]> {
  const searchRoots = roots?.length ? roots : defaultAntigravityRoots();
  const files: string[] = [];
  for (const root of searchRoots) {
    await walkBrainTranscripts(root, files);
  }
  files.sort();
  return files;
}

export async function parseAntigravityFile(
  filePath: string,
): Promise<AntigravityParseResult> {
  const st = await stat(filePath);
  const parts = filePath.split("/");
  const brainIdx = parts.indexOf("brain");
  const rawId =
    brainIdx >= 0 && parts[brainIdx + 1] ? parts[brainIdx + 1]! : basename(filePath);
  const sessionId = `antigravity:${rawId}` as SessionId;

  const stats: AntigravityParseStats = { skippedLines: 0, totalLines: 0 };
  const turns: NormalizedTurn[] = [];
  let current: NormalizedTurn | undefined;
  let seq = 0;
  let startTime: string | undefined;
  let endTime: string | undefined;
  let userMessages = 0;
  let aiMessages = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  const modelsUsed = new Set<string>();
  let filesChanged = 0;
  let titleCandidate = "";
  const workspaceVotes = new Map<string, number>();
  const voteWorkspace = (dir: string) => {
    const n = dir.replace(/\\/g, "/").replace(/\/+$/, "");
    if (!n || isUnderAntigravityBrain(n)) return;
    workspaceVotes.set(n, (workspaceVotes.get(n) ?? 0) + 1);
  };

  await streamJsonlLines(filePath, (line) => {
    stats.totalLines++;
    const parsed = safeParseJson(line);
    if (!parsed) {
      stats.skippedLines++;
      return;
    }
    const rec = asRecord(parsed);
    if (!rec || typeof rec.type !== "string") {
      stats.skippedLines++;
      return;
    }

    const ts =
      (typeof rec.created_at === "string" && rec.created_at) || undefined;
    if (ts) {
      if (!startTime || ts < startTime) startTime = ts;
      if (!endTime || ts > endTime) endTime = ts;
    }

    const type = rec.type;

    if (type === "USER_INPUT") {
      const content =
        typeof rec.content === "string"
          ? stripUserRequestWrapper(rec.content)
          : "";
      if (content && !titleCandidate) titleCandidate = content;
      // ponytail: CLI replays the same USER_INPUT across internal steps; skip duplicate bubbles.
      if (
        current?.user?.role === "user" &&
        current.user.text === content &&
        !current.assistant
      ) {
        current.timestamp = ts ?? current.timestamp;
        return;
      }
      if (current) turns.push(current);
      current = {
        index: turns.length,
        timestamp: ts,
        user: {
          seq: seq++,
          role: "user",
          timestamp: ts,
          text: content,
          tags:
            typeof rec.source === "string"
              ? [`source:${rec.source}`]
              : undefined,
        },
      };
      userMessages++;
      return;
    }

    if (type === "SYSTEM_MESSAGE") {
      const content = typeof rec.content === "string" ? rec.content : "";
      // ponytail: injected system lines sit between replayed USER_INPUT; don't flush a pending user bubble.
      if (current?.user?.role === "user" && !current.assistant) {
        return;
      }
      if (current) turns.push(current);
      current = {
        index: turns.length,
        timestamp: ts,
        user: {
          seq: seq++,
          role: "system",
          timestamp: ts,
          text: content,
          tags: ["injected_system"],
        },
      };
      return;
    }

    if (type === "PLANNER_RESPONSE") {
      const model = typeof rec.model === "string" ? rec.model : undefined;
      if (model) modelsUsed.add(model);
      const thinking =
        typeof rec.thinking === "string" && rec.thinking.trim()
          ? `[thinking]\n${rec.thinking.trim()}\n[/thinking]`
          : "";
      const body =
        typeof rec.content === "string"
          ? rec.content.trim()
          : typeof rec.response === "string"
            ? rec.response.trim()
            : "";
      const assistantText = [thinking, body].filter(Boolean).join("\n\n");
      const tools = toolCallsFromAntigravity(rec.tool_calls);
      collectAntigravityWorkspaceHints(rec.tool_calls, voteWorkspace);
      const num = (v: unknown) => (typeof v === "number" && v > 0 ? v : 0);
      const inTok = num(rec.input_tokens);
      const outTok = num(rec.output_tokens);
      const cacheRead = num(rec.cache_read_tokens);
      inputTokens += inTok;
      outputTokens += outTok;
      cacheReadTokens += cacheRead;

      if (!current) current = { index: turns.length, timestamp: ts };
      const turnIndex = current.index;
      const fileChanges = fileChangesFromAntigravityTools(
        tools,
        turnIndex,
        ts,
      );
      if (fileChanges.length) filesChanged += fileChanges.length;

      current.assistant = {
        seq: seq++,
        role: "assistant",
        timestamp: ts,
        text: assistantText,
        model,
      };
      if (tools.length) current.toolCalls = tools;
      if (fileChanges.length) current.fileChanges = fileChanges;
      current.model = model;
      current.inputTokens = inTok;
      current.outputTokens = outTok;
      current.cacheReadTokens = cacheRead;
      current.timestamp = ts ?? current.timestamp;
      turns.push(current);
      current = undefined;
      aiMessages++;
      return;
    }

    if (type === "GENERIC") {
      // Tool/command stdout belongs on the preceding tool call, not as assistant prose.
      const content = typeof rec.content === "string" ? rec.content : "";
      const prev = turns[turns.length - 1];
      if (content && prev?.toolCalls?.length) {
        const lastTool = prev.toolCalls[prev.toolCalls.length - 1]!;
        lastTool.outputJson = lastTool.outputJson
          ? `${lastTool.outputJson}\n\n${content}`
          : content;
      }
      return;
    }
  });

  if (current) turns.push(current);

  const title = titleFromText(titleCandidate, rawId);
  const workspaceRoot = pickAntigravityWorkspace(workspaceVotes);

  const totalCostUsd = computeAntigravityTotalCost(turns, {
    inputTokens,
    outputTokens,
    cacheReadTokens,
    modelsUsed,
  });

  const session: NormalizedSession = {
    sessionId,
    provider: "antigravity",
    rawId,
    title,
    startTime,
    endTime,
    lastModified: endTime ?? startTime ?? new Date(st.mtimeMs).toISOString(),
    filePath,
    fileSize: st.size,
    fileMtimeMs: st.mtimeMs,
    parserVersion: ANTIGRAVITY_PARSER_VERSION,
    sourceMissing: false,
    modelsUsed: modelsUsed.size ? [...modelsUsed] : undefined,
    userMessages,
    aiMessages,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheCreationTokens: 0,
    ...(totalCostUsd > 0 ||
    inputTokens > 0 ||
    outputTokens > 0 ||
    cacheReadTokens > 0
      ? { totalCost: totalCostUsd }
      : {}),
    filesChanged,
    totalAdditions: 0,
    totalDeletions: 0,
    pinned: false,
    hidden: false,
    archived: false,
    turns,
    cwd: workspaceRoot,
    projectPath: workspaceRoot,
    canonicalProjectPath: workspaceRoot,
  };

  return { session, turns, stats };
}

export { buildAntigravityResumeCommand } from "./resume-commands.js";

export const antigravityAdapter: AntigravityAdapter = {
  id: "antigravity",
  parserVersion: ANTIGRAVITY_PARSER_VERSION,
  defaultRoots: defaultAntigravityRoots(),
  discoverAntigravityFiles,
  parseAntigravityFile,
};

function antigravityStatsToJsonl(stats: AntigravityParseStats): JsonlStreamStats {
  return {
    lineCount: stats.totalLines,
    skippedLines: stats.skippedLines,
  };
}

function extractAntigravityFileChanges(turns: NormalizedTurn[]): FileChangeRecord[] {
  const all: FileChangeRecord[] = [];
  for (const turn of turns) {
    if (turn.fileChanges?.length) {
      all.push(...turn.fileChanges);
    }
  }
  return all;
}

export const antigravityProvider: ProviderAdapter = {
  id: "antigravity",
  parserVersion: ANTIGRAVITY_PARSER_VERSION,
  discoverFiles: discoverAntigravityFiles,
  async parseFile(filePath: string): Promise<ProviderParseResult> {
    const { session, turns, stats } = await parseAntigravityFile(filePath);
    return { session, turns, stats: antigravityStatsToJsonl(stats) };
  },
  buildResumeCommand(session) {
    return buildAntigravityResumeCommand(session.rawId);
  },
  extractFileChanges: extractAntigravityFileChanges,
};