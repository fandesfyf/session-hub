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

export const CLAUDE_PARSER_VERSION = "1";

const SKIP_INDEX_TYPES = new Set([
  "api-request-route",
  "api-request-blob",
  "api-request-shape",
  "queue-operation",
]);

const META_ONLY_TYPES = new Set([
  "attachment",
  "last-prompt",
  "api-request-route",
  "api-request-blob",
  "api-request-shape",
  "queue-operation",
]);

export interface ClaudeParseStats {
  skippedLines: number;
  sidechainLines: number;
  metaOnlyLines: number;
  totalLines: number;
}

export interface ClaudeParseResult {
  session: NormalizedSession;
  turns: NormalizedTurn[];
  stats: ClaudeParseStats;
}

export interface ClaudeAdapter {
  readonly id: "claude";
  readonly parserVersion: string;
  readonly defaultRoots: string[];
  discoverClaudeFiles: (roots?: string[]) => Promise<string[]>;
  parseClaudeFile: (filePath: string) => Promise<ClaudeParseResult>;
  decodeClaudeProjectDir: (encodedDirName: string) => string;
}

function defaultClaudeRoots(): string[] {
  return [join(homedir(), ".claude", "projects")];
}

export function decodeClaudeProjectDir(encodedDirName: string): string {
  if (!encodedDirName.startsWith("-")) return encodedDirName;
  // ponytail: Claude joins path segments with '-'; only the first three tokens are
  // single-name segments (/home/<user>/...); remaining tokens rejoin with '-'.
  const tokens = encodedDirName.slice(1).split("-");
  if (tokens.length <= 3) return `/${tokens.join("/")}`;
  return `/${tokens.slice(0, 3).join("/")}/${tokens.slice(3).join("-")}`;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

function textFromClaudeContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    const rec = asRecord(block);
    if (!rec) continue;
    if (rec.type === "text" && typeof rec.text === "string") {
      parts.push(rec.text);
    } else if (rec.type === "thinking" && typeof rec.thinking === "string") {
      parts.push(`[thinking]\n${rec.thinking}`);
    } else if (rec.type === "tool_use" && typeof rec.name === "string") {
      parts.push(`[tool:${rec.name}]`);
    }
  }
  return parts.join("\n").trim();
}

function toolCallsFromContent(content: unknown): ToolCallRecord[] {
  if (!Array.isArray(content)) return [];
  const out: ToolCallRecord[] = [];
  for (const block of content) {
    const rec = asRecord(block);
    if (!rec || rec.type !== "tool_use") continue;
    const name = typeof rec.name === "string" ? rec.name : "tool";
    const id = typeof rec.id === "string" ? rec.id : undefined;
    const input = rec.input ?? rec.args;
    const argumentsJson =
      input !== undefined ? JSON.stringify(input) : undefined;
    out.push({
      id,
      name,
      argumentsJson,
      summaryLine: `${name}(${argumentsJson?.slice(0, 120) ?? ""})`,
    });
  }
  return out;
}

const FILE_TOOL_NAMES = new Set([
  "Edit",
  "Write",
  "MultiEdit",
  "Read",
  "NotebookEdit",
]);

function fileChangesFromTools(
  tools: ToolCallRecord[],
  turnIndex: number,
  timestamp?: string,
): FileChangeRecord[] {
  const changes: FileChangeRecord[] = [];
  for (const tool of tools) {
    if (!FILE_TOOL_NAMES.has(tool.name)) continue;
    if (!tool.argumentsJson) continue;
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(tool.argumentsJson) as Record<string, unknown>;
    } catch {
      continue;
    }
    const filePath =
      (typeof args.file_path === "string" && args.file_path) ||
      (typeof args.path === "string" && args.path) ||
      (typeof args.notebook_path === "string" && args.notebook_path) ||
      "";
    if (!filePath) continue;
    let operation: FileChangeRecord["operation"] = "edit";
    if (tool.name === "Write") operation = "create";
    const text =
      (typeof args.new_string === "string" && args.new_string) ||
      (typeof args.content === "string" && args.content) ||
      "";
    const old =
      (typeof args.old_string === "string" && args.old_string) || "";
    const additions = text ? text.split("\n").length : 0;
    const deletions = old ? old.split("\n").length : 0;
    changes.push({
      filePath,
      operation,
      additions,
      deletions,
      timestamp,
      turnIndex,
    });
  }
  return changes;
}

function tokensFromUsage(usage: unknown): {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreation: number;
} {
  const u = asRecord(usage);
  if (!u) return { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
  const num = (v: unknown) => (typeof v === "number" && v > 0 ? v : 0);
  return {
    input: num(u.input_tokens),
    output: num(u.output_tokens),
    cacheRead: num(u.cache_read_input_tokens),
    cacheCreation: num(u.cache_creation_input_tokens),
  };
}

function titleFromText(text: string, fallback: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  if (!oneLine) return fallback;
  return oneLine.length > 120 ? `${oneLine.slice(0, 117)}...` : oneLine;
}

async function walkJsonlFiles(dir: string, out: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      await walkJsonlFiles(full, out);
    } else if (ent.isFile() && ent.name.endsWith(".jsonl")) {
      out.push(full);
    }
  }
}

export async function discoverClaudeFiles(
  roots?: string[],
): Promise<string[]> {
  const searchRoots = roots?.length ? roots : defaultClaudeRoots();
  const files: string[] = [];
  for (const root of searchRoots) {
    await walkJsonlFiles(root, files);
  }
  files.sort();
  return files;
}

export async function parseClaudeFile(
  filePath: string,
): Promise<ClaudeParseResult> {
  const st = await stat(filePath);
  const rawId = basename(filePath, ".jsonl");
  const sessionId = `claude:${rawId}` as SessionId;
  const projectEncoded = basename(dirname(filePath));
  const projectPath = decodeClaudeProjectDir(projectEncoded);

  const stats: ClaudeParseStats = {
    skippedLines: 0,
    sidechainLines: 0,
    metaOnlyLines: 0,
    totalLines: 0,
  };

  let cwd: string | undefined;
  let gitBranch: string | undefined;
  let lastPrompt: string | undefined;
  let startTime: string | undefined;
  let endTime: string | undefined;
  const modelsUsed = new Set<string>();
  const gitBranches = new Set<string>();

  const turns: NormalizedTurn[] = [];
  let current: NormalizedTurn | undefined;
  let seq = 0;
  let totalInput = 0;
  let totalOutput = 0;
  let totalCacheRead = 0;
  let totalCacheCreation = 0;
  let userMessages = 0;
  let aiMessages = 0;
  let filesChanged = 0;
  let totalAdditions = 0;
  let totalDeletions = 0;

  const pushAssistant = (
    rec: Record<string, unknown>,
    msg: Record<string, unknown>,
    isSidechain: boolean,
  ) => {
    const text = textFromClaudeContent(msg.content);
    const tools = toolCallsFromContent(msg.content);
    const model =
      (typeof msg.model === "string" && msg.model) ||
      (typeof rec.requestedModel === "string" && rec.requestedModel) ||
      undefined;
    if (model) modelsUsed.add(model);
    const tokens = tokensFromUsage(msg.usage);
    totalInput += tokens.input;
    totalOutput += tokens.output;
    totalCacheRead += tokens.cacheRead;
    totalCacheCreation += tokens.cacheCreation;

    const ts =
      (typeof rec.timestamp === "string" && rec.timestamp) || undefined;
    if (ts) {
      if (!startTime || ts < startTime) startTime = ts;
      if (!endTime || ts > endTime) endTime = ts;
    }

    if (isSidechain) {
      stats.sidechainLines++;
      return;
    }

    if (!current) {
      current = { index: turns.length };
    }
    const turnIndex = current.index;
    const fileChanges = fileChangesFromTools(tools, turnIndex, ts);
    if (fileChanges.length) {
      filesChanged += fileChanges.length;
      for (const fc of fileChanges) {
        totalAdditions += fc.additions;
        totalDeletions += fc.deletions;
      }
    }

    current.assistant = {
      seq: seq++,
      role: "assistant",
      timestamp: ts,
      text,
      model,
      tokensJson: msg.usage ? JSON.stringify(msg.usage) : undefined,
    };
    if (tools.length) current.toolCalls = tools;
    if (fileChanges.length) current.fileChanges = fileChanges;
    if (model) current.model = model;
    current.inputTokens = tokens.input;
    current.outputTokens = tokens.output;
    current.cacheReadTokens = tokens.cacheRead;
    current.cacheCreationTokens = tokens.cacheCreation;
    current.timestamp = ts ?? current.timestamp;
    aiMessages++;
    turns.push(current);
    current = undefined;
  };

  const pushUser = (rec: Record<string, unknown>, isSidechain: boolean) => {
    if (isSidechain) {
      stats.sidechainLines++;
      return;
    }
    const msg = asRecord(rec.message);
    const text = msg ? textFromClaudeContent(msg.content) : "";
    const ts =
      (typeof rec.timestamp === "string" && rec.timestamp) ||
      (typeof rec.sentAtMs === "number"
        ? new Date(rec.sentAtMs).toISOString()
        : undefined);
    if (typeof rec.cwd === "string") cwd = rec.cwd;
    if (typeof rec.gitBranch === "string") {
      gitBranch = rec.gitBranch;
      gitBranches.add(rec.gitBranch);
    }
    if (ts) {
      if (!startTime || ts < startTime) startTime = ts;
      if (!endTime || ts > endTime) endTime = ts;
    }

    if (current) {
      turns.push(current);
    }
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
  };

  await streamJsonlLines(filePath, (line) => {
    stats.totalLines++;
    const parsed = safeParseJson(line);
    if (!parsed) {
      stats.skippedLines++;
      return;
    }
    const rec = asRecord(parsed);
    if (!rec) {
      stats.skippedLines++;
      return;
    }

    const type = typeof rec.type === "string" ? rec.type : "";
    if (SKIP_INDEX_TYPES.has(type)) {
      stats.metaOnlyLines++;
      return;
    }
    if (META_ONLY_TYPES.has(type)) {
      stats.metaOnlyLines++;
      if (type === "last-prompt" && typeof rec.lastPrompt === "string") {
        lastPrompt = rec.lastPrompt;
      }
      return;
    }

    const isSidechain = rec.isSidechain === true;

    if (type === "user") {
      pushUser(rec, isSidechain);
      return;
    }

    if (type === "assistant") {
      const msg = asRecord(rec.message);
      if (!msg) return;
      pushAssistant(rec, msg, isSidechain);
      return;
    }

    if (type === "system") {
      stats.metaOnlyLines++;
      return;
    }
  });

  if (current) {
    turns.push(current);
  }

  const titleSource =
    lastPrompt ??
    turns.find((t) => t.user?.text)?.user?.text ??
    rawId;
  const title = titleFromText(titleSource, rawId);

  const session: NormalizedSession = {
    sessionId,
    provider: "claude",
    rawId,
    projectPath,
    canonicalProjectPath: cwd ?? projectPath,
    cwd: cwd ?? projectPath,
    title,
    startTime,
    endTime,
    lastModified: endTime ?? startTime ?? new Date(st.mtimeMs).toISOString(),
    filePath,
    fileSize: st.size,
    fileMtimeMs: st.mtimeMs,
    parserVersion: CLAUDE_PARSER_VERSION,
    sourceMissing: false,
    gitBranches: gitBranches.size
      ? [...gitBranches]
      : gitBranch
        ? [gitBranch]
        : undefined,
    modelsUsed: modelsUsed.size ? [...modelsUsed] : undefined,
    userMessages,
    aiMessages,
    inputTokens: totalInput,
    outputTokens: totalOutput,
    cacheReadTokens: totalCacheRead,
    cacheCreationTokens: totalCacheCreation,
    filesChanged,
    totalAdditions,
    totalDeletions,
    pinned: false,
    hidden: false,
    archived: false,
    turns,
    nativeResumeCommand: `claude --resume ${rawId}`,
  };

  return { session, turns, stats };
}

export const claudeAdapter: ClaudeAdapter = {
  id: "claude",
  parserVersion: CLAUDE_PARSER_VERSION,
  defaultRoots: defaultClaudeRoots(),
  discoverClaudeFiles,
  parseClaudeFile,
  decodeClaudeProjectDir,
};

function claudeStatsToJsonl(stats: ClaudeParseStats): JsonlStreamStats {
  return {
    lineCount: stats.totalLines,
    skippedLines: stats.skippedLines,
  };
}

function extractClaudeFileChanges(turns: NormalizedTurn[]): FileChangeRecord[] {
  const all: FileChangeRecord[] = [];
  for (const turn of turns) {
    if (turn.fileChanges?.length) {
      all.push(...turn.fileChanges);
    }
  }
  return all;
}

export const claudeProvider: ProviderAdapter = {
  id: "claude",
  parserVersion: CLAUDE_PARSER_VERSION,
  discoverFiles: discoverClaudeFiles,
  async parseFile(filePath: string): Promise<ProviderParseResult> {
    const { session, turns, stats } = await parseClaudeFile(filePath);
    return { session, turns, stats: claudeStatsToJsonl(stats) };
  },
  buildResumeCommand(session) {
    return `claude --resume ${session.rawId}`;
  },
  extractFileChanges: extractClaudeFileChanges,
};