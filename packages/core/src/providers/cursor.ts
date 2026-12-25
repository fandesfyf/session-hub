import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

import type {
  FileChangeRecord,
  MessageRole,
  NormalizedMessage,
  NormalizedSession,
  NormalizedTurn,
  SessionId,
  ToolCallRecord,
} from "../types.js";
import {
  type ProviderAdapter,
  type ProviderParseResult,
  fileStatOrThrow,
  streamJsonlFile,
} from "./base.js";
import { calculateCost } from "../services/pricing.js";
import {
  lookupCursorChatStoreModel,
  lookupCursorChatStoreCreatedAt,
  lookupCursorComposerCreatedAt,
  lookupCursorComposerModel,
  lookupCursorComposerTokenUsage,
} from "./cursor-composer.js";
import { buildCursorResumeCommand } from "./resume-commands.js";
import {
  decodeCursorProjectSlug,
  fileChangesFromToolCalls,
  mergeAssistantText,
  titleFromUserText,
} from "./utils.js";

export const CURSOR_PARSER_VERSION = "1.3.3";

const CURSOR_TIMESTAMP_TAG_RE =
  /<\s*timestamp\b[^>]*>([\s\S]*?)<\s*\/\s*timestamp\s*>/i;
const FIRST_ISO_TIMESTAMP_RE =
  /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})/;

/** Parse `<timestamp>` body or first ISO string from raw user bubble (before decoration strip). */
export function extractCursorTranscriptStartTime(
  rawText: string,
): string | undefined {
  const tagMatch = rawText.match(CURSOR_TIMESTAMP_TAG_RE);
  if (tagMatch?.[1]) {
    const fromTag = parseLooseTimestamp(tagMatch[1].trim());
    if (fromTag) {
      return fromTag;
    }
  }
  const isoMatch = rawText.match(FIRST_ISO_TIMESTAMP_RE);
  if (isoMatch?.[0]) {
    const fromIso = parseLooseTimestamp(isoMatch[0]);
    if (fromIso) {
      return fromIso;
    }
  }
  return undefined;
}

function parseLooseTimestamp(text: string): string | undefined {
  // V8 ignores parenthesized offsets like "(UTC+8)" and falls back to local TZ.
  const normalized = text.replace(
    /\(\s*(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?\s*\)/i,
    (_m, sign: string, hh: string, mm?: string) =>
      `GMT${sign}${hh.padStart(2, "0")}${mm ?? "00"}`,
  );
  const ms = Date.parse(normalized);
  if (Number.isFinite(ms)) {
    return new Date(ms).toISOString();
  }
  return undefined;
}

/** Strip Cursor agent XML wrappers from user bubble text. */
export function stripCursorUserMessageDecorations(text: string): string {
  let t = text;
  t = t.replace(/<\s*timestamp\b[^>]*>[\s\S]*?<\s*\/\s*timestamp\s*>/gi, "");
  t = t.replace(/<\s*\/?\s*user_query\s*>/gi, "");
  t = t.replace(
    /<\s*environment_context\b[^>]*>[\s\S]*?<\s*\/\s*environment_context\s*>/gi,
    "",
  );
  return t.replace(/\n{3,}/g, "\n\n").trim();
}

const CURSOR_AGENT_TRANSCRIPTS = "agent-transcripts";

interface CursorContentBlock {
  type?: string;
  text?: string;
  name?: string;
  input?: unknown;
  id?: string;
  tool_use_id?: string;
  thinking?: string;
  content?: unknown;
}

interface CursorLine {
  role?: string;
  type?: string;
  status?: string;
  message?: {
    content?: string | CursorContentBlock[];
    role?: string;
    model?: string;
  };
}

function defaultCursorRoots(): string[] {
  return [join(homedir(), ".cursor", "projects")];
}

async function walkDir(dir: string, out: string[]): Promise<void> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      await walkDir(full, out);
    } else if (ent.isFile() && ent.name.endsWith(".jsonl")) {
      const parts = full.split(/[/\\]/);
      const idx = parts.lastIndexOf(CURSOR_AGENT_TRANSCRIPTS);
      if (idx >= 0 && parts.length > idx + 2) {
        out.push(full);
      }
    }
  }
}

function extractTextFromContent(
  content: string | CursorContentBlock[] | undefined,
  toolCalls: ToolCallRecord[],
  thinkingParts: string[],
  modelsUsed?: Set<string>,
): string {
  if (content == null) {
    return "";
  }
  if (typeof content === "string") {
    return content;
  }
  const texts: string[] = [];
  for (const block of content) {
    const type = block.type ?? "text";
    if (type === "text" && typeof block.text === "string") {
      texts.push(block.text);
    } else if (type === "thinking" && typeof block.thinking === "string") {
      thinkingParts.push(block.thinking);
    } else if (
      type === "tool_use" ||
      type === "tool-call" ||
      type === "tool_call"
    ) {
      const name = block.name ?? "tool";
      const args =
        block.input != null ? JSON.stringify(block.input) : undefined;
      if (block.input != null && typeof block.input === "object") {
        const toolModel = (block.input as { model?: unknown }).model;
        if (typeof toolModel === "string" && toolModel.trim()) {
          modelsUsed?.add(toolModel.trim());
        }
      }
      toolCalls.push({
        id: block.id,
        name,
        argumentsJson: args,
        summaryLine: `${name}(${args ? args.slice(0, 80) : ""})`,
      });
    } else if (type === "tool_result" || type === "tool-result") {
      const outText =
        typeof block.content === "string"
          ? block.content
          : JSON.stringify(block.content ?? block.text ?? "");
      toolCalls.push({
        id: block.tool_use_id,
        name: "tool_result",
        outputJson: outText.slice(0, 4000),
        summaryLine: `tool_result(${outText.slice(0, 60)})`,
      });
    }
  }
  return texts.join("\n").trim();
}

function cursorRawIdFromPath(filePath: string): string {
  const base = basename(filePath, ".jsonl");
  if (base) {
    return base;
  }
  return basename(dirname(filePath));
}

function projectSlugFromPath(filePath: string): string | undefined {
  const parts = filePath.split(/[/\\]/);
  const pIdx = parts.indexOf("projects");
  if (pIdx >= 0 && parts[pIdx + 1]) {
    return parts[pIdx + 1];
  }
  return undefined;
}

function finalizeTurn(
  turns: NormalizedTurn[],
  draft: TurnDraft | null,
): TurnDraft | null {
  if (!draft?.user) {
    return null;
  }
  const index = turns.length;
  const toolCalls = draft.toolCalls.length > 0 ? [...draft.toolCalls] : undefined;
  const turn: NormalizedTurn = {
    index,
    user: draft.user,
    ...(draft.assistant ? { assistant: draft.assistant } : {}),
    ...(toolCalls ? { toolCalls } : {}),
    ...(draft.model ? { model: draft.model } : {}),
  };
  const fileChanges = fileChangesFromToolCalls(index, toolCalls);
  if (fileChanges.length > 0) {
    turn.fileChanges = fileChanges;
  }
  turns.push(turn);
  return null;
}

interface TurnDraft {
  user?: NormalizedMessage;
  assistant?: NormalizedMessage;
  toolCalls: ToolCallRecord[];
  model?: string;
}

function makeMessage(
  role: MessageRole,
  text: string,
  seq: number,
  model?: string,
): NormalizedMessage {
  return {
    seq,
    role,
    text,
    ...(model ? { model } : {}),
  };
}

async function parseCursorFile(filePath: string): Promise<ProviderParseResult> {
  const fileInfo = await fileStatOrThrow(filePath);
  const rawId = cursorRawIdFromPath(filePath);
  const sessionId = `cursor:${rawId}` as SessionId;
  const slug = projectSlugFromPath(filePath);
  const decoded = slug ? decodeCursorProjectSlug(slug) : undefined;

  const turns: NormalizedTurn[] = [];
  let draft: TurnDraft | null = null;
  let seq = 0;
  let userCount = 0;
  let aiCount = 0;
  let title = "";
  const modelsUsed = new Set<string>();
  let totalAdds = 0;
  let totalDels = 0;
  const filePathSet = new Set<string>();
  let transcriptStartTime: string | undefined;

  const stats = await streamJsonlFile(filePath, (value) => {
    const line = value as CursorLine;

    if (line.type === "turn_ended") {
      draft = finalizeTurn(turns, draft);
      return;
    }

    const role = line.role ?? line.message?.role;
    if (role !== "user" && role !== "assistant") {
      return;
    }

    const toolCalls: ToolCallRecord[] = [];
    const thinkingParts: string[] = [];
    const rawText = extractTextFromContent(
      line.message?.content,
      toolCalls,
      thinkingParts,
      modelsUsed,
    );
    let text = rawText;
    if (role === "user") {
      if (!transcriptStartTime) {
        transcriptStartTime = extractCursorTranscriptStartTime(rawText);
      }
      text = stripCursorUserMessageDecorations(rawText);
    }
    const model = line.message?.model;
    if (model) {
      modelsUsed.add(model);
    }

    if (role === "user") {
      draft = finalizeTurn(turns, draft);
      if (!title && text) {
        title = titleFromUserText(text);
      }
      userCount += 1;
      const userMsg = makeMessage("user", text, seq++, model);
      draft = {
        user: userMsg,
        toolCalls: [...toolCalls],
        ...(model ? { model } : {}),
      };
      return;
    }

    if (!draft) {
      draft = { toolCalls: [] };
    }
    aiCount += 1;
    const assistantText = mergeAssistantText(
      draft.assistant?.text,
      thinkingParts.length
        ? `${text}\n\n[thinking]\n${thinkingParts.join("\n")}`.trim()
        : text,
    );
    draft.assistant = makeMessage("assistant", assistantText, seq++, model ?? draft.model);
    draft.toolCalls.push(...toolCalls);
    if (model) {
      draft.model = model;
    }
  });

  draft = finalizeTurn(turns, draft);

  const composerModel = lookupCursorComposerModel(rawId);
  if (composerModel) {
    modelsUsed.add(composerModel);
  } else if (modelsUsed.size === 0) {
    const chatStoreModel = lookupCursorChatStoreModel(rawId);
    if (chatStoreModel) {
      modelsUsed.add(chatStoreModel);
    }
  }

  const composerTokens = lookupCursorComposerTokenUsage(rawId);
  const inputTokens = composerTokens?.inputTokens ?? 0;
  const outputTokens = composerTokens?.outputTokens ?? 0;
  const primaryModel =
    (composerModel ?? [...modelsUsed][0] ?? "cursor").trim() || "cursor";
  const costBreakdown = calculateCost(primaryModel, {
    inputTokens,
    outputTokens,
  });
  let startTime =
    lookupCursorComposerCreatedAt(rawId) ?? lookupCursorChatStoreCreatedAt(rawId);
  if (!startTime) {
    startTime = transcriptStartTime;
  }
  if (!startTime) {
    const fallbackMs =
      fileInfo.birthtimeMs > 0 ? fileInfo.birthtimeMs : fileInfo.mtimeMs;
    startTime = new Date(fallbackMs).toISOString();
  }

  if (!title) {
    title = `Cursor ${rawId.slice(0, 8)}`;
  }

  for (const turn of turns) {
    for (const fc of turn.fileChanges ?? []) {
      filePathSet.add(fc.filePath);
      totalAdds += fc.additions;
      totalDels += fc.deletions;
    }
  }

  const session: NormalizedSession = {
    sessionId,
    provider: "cursor",
    rawId,
    title,
    lastModified: fileInfo.mtimeIso,
    filePath,
    fileSize: fileInfo.size,
    fileMtimeMs: fileInfo.mtimeMs,
    parserVersion: CURSOR_PARSER_VERSION,
    sourceMissing: false,
    userMessages: userCount,
    aiMessages: aiCount,
    inputTokens,
    outputTokens,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    filesChanged: filePathSet.size,
    totalAdditions: totalAdds,
    totalDeletions: totalDels,
    pinned: false,
    hidden: false,
    archived: false,
    turns,
    nativeResumeCommand: buildCursorResumeCommand(rawId),
    ...(slug ? { projectPath: slug } : {}),
    ...(decoded ? { cwd: decoded, canonicalProjectPath: decoded } : {}),
    ...(modelsUsed.size > 0
      ? { modelsUsed: [...modelsUsed] }
      : {}),
    ...(costBreakdown.totalUsd > 0 ? { totalCost: costBreakdown.totalUsd } : {}),
    ...(startTime ? { startTime } : {}),
  };

  return { session, turns, stats };
}

export { buildCursorResumeCommand } from "./resume-commands.js";

export const cursorProvider: ProviderAdapter = {
  id: "cursor",
  parserVersion: CURSOR_PARSER_VERSION,

  async discoverFiles(roots?: string[]): Promise<string[]> {
    const searchRoots = roots?.length ? roots : defaultCursorRoots();
    const files: string[] = [];
    for (const root of searchRoots) {
      await walkDir(root, files);
    }
    files.sort();
    return files;
  },

  parseFile(filePath: string): Promise<ProviderParseResult> {
    return parseCursorFile(filePath);
  },

  buildResumeCommand(session): string {
    return buildCursorResumeCommand(session.rawId);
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