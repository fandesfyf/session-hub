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
import { safeParseJson, streamJsonlLines } from "./streamLines.js";
import { buildGrokResumeCommand } from "./resume-commands.js";

export const GROK_PARSER_VERSION = "1";

export interface GrokParseStats {
  skippedLines: number;
  syntheticFiltered: number;
  totalLines: number;
}

export interface GrokParseResult {
  session: NormalizedSession;
  turns: NormalizedTurn[];
  stats: GrokParseStats;
}

export interface GrokAdapter {
  readonly id: "grok";
  readonly parserVersion: string;
  readonly defaultRoots: string[];
  discoverGrokFiles: (roots?: string[]) => Promise<string[]>;
  parseGrokFile: (filePath: string) => Promise<GrokParseResult>;
  decodeGrokEncodedCwd: (encoded: string) => string;
}

function defaultGrokRoots(): string[] {
  return [join(homedir(), ".grok", "sessions")];
}

export function decodeGrokEncodedCwd(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

function textFromGrokContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    const rec = asRecord(block);
    if (rec?.type === "text" && typeof rec.text === "string") {
      parts.push(rec.text);
    }
  }
  return parts.join("\n").trim();
}

function titleFromText(text: string, fallback: string): string {
  const stripped = text
    .replace(/<\/?user_query>/gi, "")
    .replace(/<\/?system_reminder>/gi, "")
    .trim();
  const oneLine = stripped.replace(/\s+/g, " ").trim();
  if (!oneLine) return fallback;
  return oneLine.length > 120 ? `${oneLine.slice(0, 117)}...` : oneLine;
}

function toolCallsFromGrok(raw: unknown): ToolCallRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: ToolCallRecord[] = [];
  for (const item of raw) {
    const rec = asRecord(item);
    if (!rec) continue;
    const name =
      (typeof rec.name === "string" && rec.name) ||
      (typeof rec.function === "string" && rec.function) ||
      "tool";
    const args = rec.arguments ?? rec.input ?? rec.args;
    const argumentsJson =
      typeof args === "string"
        ? args
        : args !== undefined
          ? JSON.stringify(args)
          : undefined;
    out.push({
      name,
      argumentsJson,
      summaryLine: `${name}(${argumentsJson?.slice(0, 100) ?? ""})`,
    });
  }
  return out;
}

function isSyntheticInjection(rec: Record<string, unknown>): boolean {
  if (typeof rec.synthetic_reason === "string" && rec.synthetic_reason) {
    return true;
  }
  const text = textFromGrokContent(rec.content);
  if (
    rec.type === "user" &&
    text.startsWith("<system-reminder>") &&
    text.includes("skills are available")
  ) {
    return true;
  }
  return false;
}

async function walkGrokChatFiles(sessionsRoot: string, out: string[]): Promise<void> {
  let encodedCwds;
  try {
    encodedCwds = await readdir(sessionsRoot, { withFileTypes: true });
  } catch {
    return;
  }
  for (const cwdEnt of encodedCwds) {
    if (!cwdEnt.isDirectory()) continue;
    const cwdDir = join(sessionsRoot, cwdEnt.name);
    let sessionDirs;
    try {
      sessionDirs = await readdir(cwdDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const sesEnt of sessionDirs) {
      if (!sesEnt.isDirectory()) continue;
      const history = join(cwdDir, sesEnt.name, "chat_history.jsonl");
      try {
        const st = await stat(history);
        if (st.isFile()) out.push(history);
      } catch {
        // no chat history
      }
    }
  }
}

export async function discoverGrokFiles(roots?: string[]): Promise<string[]> {
  const searchRoots = roots?.length ? roots : defaultGrokRoots();
  const files: string[] = [];
  for (const root of searchRoots) {
    await walkGrokChatFiles(root, files);
  }
  files.sort();
  return files;
}

export async function parseGrokFile(
  filePath: string,
): Promise<GrokParseResult> {
  const st = await stat(filePath);
  const rawId = basename(dirname(filePath));
  const encodedCwd = basename(dirname(dirname(filePath)));
  const projectPath = decodeGrokEncodedCwd(encodedCwd);
  const sessionId = `grok:${rawId}` as SessionId;

  const stats: GrokParseStats = {
    skippedLines: 0,
    syntheticFiltered: 0,
    totalLines: 0,
  };

  const turns: NormalizedTurn[] = [];
  let current: NormalizedTurn | undefined;
  let seq = 0;
  let userMessages = 0;
  let aiMessages = 0;
  let startTime: string | undefined;
  let endTime: string | undefined;
  let titleCandidate = "";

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

    if (isSyntheticInjection(rec)) {
      stats.syntheticFiltered++;
      return;
    }

    const type = rec.type;
    const text = textFromGrokContent(rec.content);
    const ts =
      (typeof rec.timestamp === "string" && rec.timestamp) ||
      (typeof rec.created_at === "string" && rec.created_at) ||
      undefined;
    if (ts) {
      if (!startTime || ts < startTime) startTime = ts;
      if (!endTime || ts > endTime) endTime = ts;
    }

    if (type === "system") {
      if (current) turns.push(current);
      current = {
        index: turns.length,
        timestamp: ts,
        user: {
          seq: seq++,
          role: "system",
          timestamp: ts,
          text,
        },
      };
      return;
    }

    if (type === "user") {
      if (text && !titleCandidate) titleCandidate = text;
      if (current) turns.push(current);
      current = {
        index: turns.length,
        timestamp: ts,
        user: {
          seq: seq++,
          role: "user",
          timestamp: ts,
          text,
        },
      };
      userMessages++;
      return;
    }

    if (type === "assistant") {
      const tools = toolCallsFromGrok(rec.tool_calls);
      if (!current) current = { index: turns.length, timestamp: ts };
      current.assistant = {
        seq: seq++,
        role: "assistant",
        timestamp: ts,
        text,
        model: typeof rec.model === "string" ? rec.model : undefined,
      };
      if (tools.length) current.toolCalls = tools;
      current.timestamp = ts ?? current.timestamp;
      turns.push(current);
      current = undefined;
      aiMessages++;
    }
  });

  if (current) turns.push(current);

  const title = titleFromText(titleCandidate, rawId);

  const session: NormalizedSession = {
    sessionId,
    provider: "grok",
    rawId,
    projectPath,
    canonicalProjectPath: projectPath,
    cwd: projectPath,
    title,
    startTime,
    endTime,
    lastModified: endTime ?? startTime ?? new Date(st.mtimeMs).toISOString(),
    filePath,
    fileSize: st.size,
    fileMtimeMs: st.mtimeMs,
    parserVersion: GROK_PARSER_VERSION,
    sourceMissing: false,
    userMessages,
    aiMessages,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    filesChanged: 0,
    totalAdditions: 0,
    totalDeletions: 0,
    pinned: false,
    hidden: false,
    archived: false,
    turns,
    nativeResumeCommand: buildGrokResumeCommand(rawId),
  };

  return { session, turns, stats };
}

export { buildGrokResumeCommand } from "./resume-commands.js";

export const grokAdapter: GrokAdapter = {
  id: "grok",
  parserVersion: GROK_PARSER_VERSION,
  defaultRoots: defaultGrokRoots(),
  discoverGrokFiles,
  parseGrokFile,
  decodeGrokEncodedCwd,
};

function grokStatsToJsonl(stats: GrokParseStats): JsonlStreamStats {
  return {
    lineCount: stats.totalLines,
    skippedLines: stats.skippedLines,
  };
}

export const grokProvider: ProviderAdapter = {
  id: "grok",
  parserVersion: GROK_PARSER_VERSION,
  discoverFiles: discoverGrokFiles,
  async parseFile(filePath: string): Promise<ProviderParseResult> {
    const { session, turns, stats } = await parseGrokFile(filePath);
    return { session, turns, stats: grokStatsToJsonl(stats) };
  },
  buildResumeCommand(session) {
    return buildGrokResumeCommand(session.rawId);
  },
  extractFileChanges(turns) {
    const all: FileChangeRecord[] = [];
    for (const turn of turns) {
      if (turn.fileChanges?.length) {
        all.push(...turn.fileChanges);
      }
    }
    return all;
  },
};