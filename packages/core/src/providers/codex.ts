import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import type {
  FileChangeRecord,
  NormalizedMessage,
  NormalizedSession,
  NormalizedTurn,
  ProviderId,
  QuotaSnapshot,
  SessionId,
  ToolCallRecord,
} from "../types.js";
import {
  type ProviderAdapter,
  type ProviderParseResult,
  fileStatOrThrow,
  streamJsonlFile,
} from "./base.js";
import {
  fileChangesFromToolCalls,
  mergeAssistantText,
  titleFromUserText,
} from "./utils.js";

export const CODEX_PARSER_VERSION = "1.0.0";

interface CodexLine {
  timestamp?: string;
  type?: string;
  payload?: Record<string, unknown>;
}

function defaultCodexRoots(): string[] {
  const home = homedir();
  return [
    join(home, ".codex", "sessions"),
    join(home, ".codex", "archived_sessions"),
  ];
}

async function walkCodexJsonl(dir: string, out: string[]): Promise<void> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      await walkCodexJsonl(full, out);
    } else if (ent.isFile() && ent.name.endsWith(".jsonl")) {
      out.push(full);
    }
  }
}

function asRecord(v: unknown): Record<string, unknown> | undefined {
  return v != null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : undefined;
}

function messageTextFromCodexPayload(payload: Record<string, unknown>): string {
  const role = String(payload.role ?? "");
  const content = payload.content;
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }
  const parts: string[] = [];
  for (const block of content) {
    const b = asRecord(block);
    if (!b) {
      continue;
    }
    const t = b.type;
    if (t === "input_text" || t === "output_text" || t === "text") {
      if (typeof b.text === "string") {
        parts.push(b.text);
      }
    }
  }
  const joined = parts.join("\n").trim();
  if (role === "developer") {
    return "";
  }
  return joined;
}

function parseFunctionCall(
  payload: Record<string, unknown>,
  outputsByCallId: Map<string, string>,
): ToolCallRecord {
  const name = String(payload.name ?? "function_call");
  const callId =
    typeof payload.call_id === "string" ? payload.call_id : undefined;
  const argsRaw = payload.arguments;
  const argsStr =
    typeof argsRaw === "string"
      ? argsRaw
      : argsRaw != null
        ? JSON.stringify(argsRaw)
        : undefined;
  const output = callId ? outputsByCallId.get(callId) : undefined;
  return {
    id: callId ?? (typeof payload.id === "string" ? payload.id : undefined),
    name,
    argumentsJson: argsStr,
    ...(output ? { outputJson: output.slice(0, 4000) } : {}),
    summaryLine: `${name}(${argsStr ? argsStr.slice(0, 80) : ""})`,
  };
}

function tokenUsageFromInfo(info: Record<string, unknown> | undefined): {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreation: number;
} {
  const total = asRecord(info?.total_token_usage);
  const last = asRecord(info?.last_token_usage);
  const pick = (obj: Record<string, unknown> | undefined, key: string): number => {
    const v = obj?.[key];
    return typeof v === "number" ? v : 0;
  };
  const src = total && pick(total, "total_tokens") > 0 ? total : last;
  return {
    input: pick(src, "input_tokens"),
    output: pick(src, "output_tokens"),
    cacheRead: pick(src, "cached_input_tokens"),
    cacheCreation: pick(src, "cache_write_input_tokens"),
  };
}

function extractGitBranches(meta: Record<string, unknown> | undefined): string[] | undefined {
  const git = asRecord(meta?.git);
  if (!git) {
    return undefined;
  }
  const branch = git.branch;
  if (typeof branch === "string" && branch) {
    return [branch];
  }
  return undefined;
}

interface CodexTurnDraft {
  user?: NormalizedMessage;
  assistant?: NormalizedMessage;
  toolCalls: ToolCallRecord[];
  model?: string;
  effort?: string;
  timestamp?: string;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
}

async function parseCodexFile(filePath: string): Promise<ProviderParseResult> {
  const fileInfo = await fileStatOrThrow(filePath);
  let rawId = "";
  let cwd: string | undefined;
  let title = "";
  let sessionStart: string | undefined;
  let sessionEnd: string | undefined;
  const modelsUsed = new Set<string>();
  const gitBranches: string[] = [];

  const turns: NormalizedTurn[] = [];
  let draft: CodexTurnDraft | null = null;
  let seq = 0;
  let userCount = 0;
  let aiCount = 0;

  let totalInput = 0;
  let totalOutput = 0;
  let totalCacheRead = 0;
  let totalCacheCreation = 0;

  let latestRateLimits: unknown;
  let latestRateLimitsAt: string | undefined;
  const outputsByCallId = new Map<string, string>();

  const finalizeDraft = () => {
    if (!draft?.user) {
      draft = null;
      return;
    }
    const index = turns.length;
    const toolCalls = draft.toolCalls.length > 0 ? [...draft.toolCalls] : undefined;
    const turn: NormalizedTurn = {
      index,
      timestamp: draft.timestamp,
      user: draft.user,
      ...(draft.assistant ? { assistant: draft.assistant } : {}),
      ...(toolCalls ? { toolCalls } : {}),
      ...(draft.model ? { model: draft.model } : {}),
      ...(draft.inputTokens != null ? { inputTokens: draft.inputTokens } : {}),
      ...(draft.outputTokens != null ? { outputTokens: draft.outputTokens } : {}),
      ...(draft.cacheReadTokens != null
        ? { cacheReadTokens: draft.cacheReadTokens }
        : {}),
      ...(draft.cacheCreationTokens != null
        ? { cacheCreationTokens: draft.cacheCreationTokens }
        : {}),
    };
    const fileChanges = fileChangesFromToolCalls(
      index,
      toolCalls,
      draft.timestamp,
    );
    if (fileChanges.length > 0) {
      turn.fileChanges = fileChanges;
    }
    turns.push(turn);
    draft = null;
  };

  const stats = await streamJsonlFile(filePath, (value) => {
    const row = value as CodexLine;
    const ts = row.timestamp;
    if (ts) {
      sessionEnd = ts;
      if (!sessionStart) {
        sessionStart = ts;
      }
    }

    const payload = asRecord(row.payload);
    if (!row.type || !payload) {
      return;
    }

    switch (row.type) {
      case "session_meta": {
        const sid = payload.session_id ?? payload.id;
        if (typeof sid === "string") {
          rawId = sid;
        }
        if (typeof payload.cwd === "string") {
          cwd = payload.cwd;
        }
        const branches = extractGitBranches(payload);
        if (branches) {
          gitBranches.push(...branches);
        }
        if (typeof payload.timestamp === "string" && !sessionStart) {
          sessionStart = payload.timestamp;
        }
        break;
      }
      case "turn_context": {
        if (typeof payload.model === "string") {
          modelsUsed.add(payload.model);
          if (draft) {
            draft.model = payload.model;
          }
        }
        break;
      }
      case "event_msg": {
        const evt = payload.type;
        if (evt === "task_started") {
          finalizeDraft();
          draft = { toolCalls: [] };
        } else if (evt === "task_complete") {
          finalizeDraft();
        } else if (evt === "token_count") {
          const usage = tokenUsageFromInfo(asRecord(payload.info));
          totalInput = Math.max(totalInput, usage.input);
          totalOutput = Math.max(totalOutput, usage.output);
          totalCacheRead = Math.max(totalCacheRead, usage.cacheRead);
          totalCacheCreation = Math.max(totalCacheCreation, usage.cacheCreation);
          if (draft) {
            draft.inputTokens = usage.input;
            draft.outputTokens = usage.output;
            draft.cacheReadTokens = usage.cacheRead;
            draft.cacheCreationTokens = usage.cacheCreation;
          }
          if (payload.rate_limits != null) {
            latestRateLimits = payload.rate_limits;
            latestRateLimitsAt = ts ?? new Date().toISOString();
          }
        }
        break;
      }
      case "response_item": {
        const itemType = payload.type;
        if (itemType === "function_call_output") {
          const callId =
            typeof payload.call_id === "string" ? payload.call_id : "";
          const output =
            typeof payload.output === "string"
              ? payload.output
              : JSON.stringify(payload.output ?? "");
          if (callId) {
            outputsByCallId.set(callId, output);
          }
          break;
        }
        if (itemType === "function_call") {
          const call = parseFunctionCall(payload, outputsByCallId);
          if (!draft) {
            draft = { toolCalls: [] };
          }
          draft.toolCalls.push(call);
          break;
        }
        if (itemType === "message") {
          const role = String(payload.role ?? "");
          const text = messageTextFromCodexPayload(payload);
          if (!text && role === "developer") {
            break;
          }
          if (role === "user") {
            finalizeDraft();
            if (!title && text) {
              title = titleFromUserText(text);
            }
            userCount += 1;
            draft = {
              toolCalls: [],
              timestamp: ts,
              user: { seq: seq++, role: "user", text, timestamp: ts },
            };
          } else if (role === "assistant") {
            if (!draft) {
              draft = { toolCalls: [] };
            }
            aiCount += 1;
            const merged = mergeAssistantText(draft.assistant?.text, text);
            draft.assistant = {
              seq: seq++,
              role: "assistant",
              text: merged,
              timestamp: ts,
              ...(draft.model ? { model: draft.model } : {}),
            };
            if (ts) {
              draft.timestamp = ts;
            }
          }
        }
        break;
      }
      default:
        break;
    }
  });

  finalizeDraft();

  if (!rawId) {
    const base = filePath.replace(/\\/g, "/").split("/").pop() ?? "unknown";
    const m = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(
      base,
    );
    rawId = m?.[1] ?? base.replace(/\.jsonl$/i, "");
  }

  if (!title) {
    title = `Codex ${rawId.slice(0, 8)}`;
  }

  const filePathSet = new Set<string>();
  let totalAdds = 0;
  let totalDels = 0;
  for (const turn of turns) {
    for (const fc of turn.fileChanges ?? []) {
      filePathSet.add(fc.filePath);
      totalAdds += fc.additions;
      totalDels += fc.deletions;
    }
  }

  const sessionId = `codex:${rawId}` as SessionId;
  const rateLimitsJson =
    latestRateLimits != null ? JSON.stringify(latestRateLimits) : undefined;

  let quotaSnapshot: QuotaSnapshot | undefined;
  if (rateLimitsJson && latestRateLimitsAt) {
    quotaSnapshot = {
      provider: "codex" as ProviderId,
      recordedAt: latestRateLimitsAt,
      rawJson: rateLimitsJson,
    };
  }

  const session: NormalizedSession = {
    sessionId,
    provider: "codex",
    rawId,
    title,
    lastModified: sessionEnd ?? fileInfo.mtimeIso,
    filePath,
    fileSize: fileInfo.size,
    fileMtimeMs: fileInfo.mtimeMs,
    parserVersion: CODEX_PARSER_VERSION,
    sourceMissing: false,
    userMessages: userCount,
    aiMessages: aiCount,
    inputTokens: totalInput,
    outputTokens: totalOutput,
    cacheReadTokens: totalCacheRead,
    cacheCreationTokens: totalCacheCreation,
    filesChanged: filePathSet.size,
    totalAdditions: totalAdds,
    totalDeletions: totalDels,
    pinned: false,
    hidden: false,
    archived: false,
    turns,
    nativeResumeCommand: buildCodexResumeCommand(rawId),
    ...(cwd ? { cwd, projectPath: cwd, canonicalProjectPath: cwd } : {}),
    ...(sessionStart ? { startTime: sessionStart } : {}),
    ...(sessionEnd ? { endTime: sessionEnd } : {}),
    ...(modelsUsed.size > 0 ? { modelsUsed: [...modelsUsed] } : {}),
    ...(gitBranches.length > 0 ? { gitBranches: [...new Set(gitBranches)] } : {}),
  };

  return {
    session,
    turns,
    stats,
    ...(rateLimitsJson ? { rateLimitsJson } : {}),
    ...(quotaSnapshot ? { quotaSnapshot } : {}),
  };
}

export function buildCodexResumeCommand(rawId: string): string {
  return `codex resume ${rawId}`;
}

export const codexProvider: ProviderAdapter = {
  id: "codex",
  parserVersion: CODEX_PARSER_VERSION,

  async discoverFiles(roots?: string[]): Promise<string[]> {
    const searchRoots = roots?.length ? roots : defaultCodexRoots();
    const files: string[] = [];
    for (const root of searchRoots) {
      await walkCodexJsonl(root, files);
    }
    files.sort();
    return files;
  },

  parseFile(filePath: string): Promise<ProviderParseResult> {
    return parseCodexFile(filePath);
  },

  buildResumeCommand(session): string {
    return buildCodexResumeCommand(session.rawId);
  },

  extractFileChanges(turns: NormalizedTurn[]): FileChangeRecord[] {
    const all: FileChangeRecord[] = [];
    for (const turn of turns) {
      if (turn.fileChanges?.length) {
        all.push(...turn.fileChanges);
      }
    }
    return all;
  },
};