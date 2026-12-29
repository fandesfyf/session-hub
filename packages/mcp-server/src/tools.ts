import fs from "node:fs";
import { access } from "node:fs/promises";
import path from "node:path";

import {
  exportSessionMarkdown,
  getProviderAdapter,
  lineReferencesToolName,
  matchesFileQuery,
  McpToolInputSchemas,
  normalizeFilePath,
  rebuildDiffFromToolCall,
  runIncrementalScan,
  streamJsonlFile,
  type ExportSessionMarkdownInput,
  type GetContextInput,
  type GetFileSessionsInput,
  type GetSessionChangesInput,
  type GetSessionInput,
  type GrepSessionsInput,
  type HideSessionInput,
  type ListRecentSessionsInput,
  type McpExtendedToolName,
  type PinSessionInput,
  type RenameSessionInput,
  type SearchSessionsInput,
  type SessionAnchor,
  type SessionId,
  type ToolCallRecord,
} from "@session-hub/core";

import { ToolInputError } from "./errors.js";
import {
  anchorToMcp,
  freshnessToMcp,
  wrapUntrustedHistory,
} from "./format.js";
import { deepSearchSessions, grepSessionsStream } from "./jsonl-scan.js";
import { refreshIndexIfNeeded, type McpToolHost } from "./host.js";
import { scanFiltersFromInput } from "./scan-filters.js";
import { writeToolsDisabledError } from "./write-gate.js";
import { decodeOffsetCursor, encodeOffsetCursor } from "./session-list.js";
import { resolveSessionFromInput } from "./session-resolve.js";

function truncateText(text: string, max: number): { text: string; truncated: boolean } {
  if (text.length <= max) {
    return { text, truncated: false };
  }
  return { text: `${text.slice(0, max)}…`, truncated: true };
}

function toolSummaryLine(tool: ToolCallRecord, maxToolChars: number): string {
  const base =
    tool.summaryLine ??
    `${tool.name}(${tool.argumentsJson ? truncateText(tool.argumentsJson, 120).text : ""})`;
  return truncateText(base, maxToolChars).text;
}

async function scan(host: McpToolHost): Promise<void> {
  await refreshIndexIfNeeded(host, async () => {
    await runIncrementalScan(host.db, host.scanOptions);
  });
}

export async function listRecentSessions(
  host: McpToolHost,
  input: ListRecentSessionsInput,
) {
  await scan(host);
  const sessions = host.db.listRecentSessions({
    cwd: input.cwd,
    tool: input.tool,
    limit: input.limit,
  });
  return {
    sessions: sessions.map(anchorToMcp),
    index_freshness: freshnessToMcp(host.db.getIndexFreshness()),
  };
}

async function filterAnchorsByToolName(
  host: McpToolHost,
  sessions: SessionAnchor[],
  toolName: string,
): Promise<SessionAnchor[]> {
  const out: SessionAnchor[] = [];
  for (const anchor of sessions) {
    const row = host.db.getSessionById(anchor.sessionId);
    const filePath = row?.filePath;
    if (!filePath) {
      continue;
    }
    try {
      await access(filePath);
    } catch {
      continue;
    }
    let found = false;
    await streamJsonlFile(filePath, (value) => {
      if (found) {
        return;
      }
      const line = typeof value === "string" ? value : JSON.stringify(value);
      if (lineReferencesToolName(line, toolName)) {
        found = true;
      }
    });
    if (found) {
      out.push(anchor);
    }
  }
  return out;
}

export async function searchSessions(host: McpToolHost, input: SearchSessionsInput) {
  await scan(host);
  let mode = input.mode;
  let hint: string | undefined;
  const filters = scanFiltersFromInput(input);

  if (mode === "quick") {
    const quick = host.db.searchQuick({
      query: input.query,
      cwd: input.cwd,
      tool: input.tool,
      timeframe: input.timeframe,
      limit: input.limit,
      cursor: input.cursor,
      model: input.model,
      since: input.since,
      until: input.until,
      has_error: input.has_error,
    });
    if (quick.sessions.length > 0) {
      let anchors = quick.sessions;
      if (input.tool_name?.trim()) {
        anchors = await filterAnchorsByToolName(host, quick.sessions, input.tool_name);
      }
      const sessions = anchors.map(anchorToMcp);
      if (sessions.length > 0) {
        return {
          sessions,
          mode: "quick" as const,
          next_cursor: quick.nextCursor,
          index_freshness: freshnessToMcp(host.db.getIndexFreshness()),
        };
      }
    }
    mode = "deep";
    hint =
      "Quick index had no matches; automatically ran deep scan over raw JSONL (including assistant text).";
  }

  const deep = await deepSearchSessions(host.db, {
    query: input.query,
    tool: input.tool,
    cwd: input.cwd,
    cursor: input.cursor,
    limit: input.limit,
    timeoutMs: host.scanTimeoutMs,
    filters,
  });

  return {
    sessions: deep.matched.map((row) =>
      anchorToMcp({
        sessionId: row.session_id as SessionId,
        provider: row.provider as import("@session-hub/core").ProviderId,
        title: row.custom_title ?? row.title,
        cwd: row.cwd ?? undefined,
        lastModified: row.last_modified,
      }),
    ),
    mode,
    hint,
    next_cursor: deep.next_cursor,
    index_freshness: freshnessToMcp(host.db.getIndexFreshness()),
  };
}

export async function getContext(host: McpToolHost, input: GetContextInput) {
  await scan(host);
  const sessionId = resolveSessionFromInput(host.db, input);
  const session = host.db.getSessionById(sessionId);
  if (!session) {
    throw new ToolInputError(`Session not found: ${sessionId}`);
  }
  const title = session.customTitle ?? session.title;
  const messages = host.db
    .getSessionMessages(sessionId)
    .filter((m) => m.message.role === "user" || m.message.role === "assistant");

  const query = input.query?.trim().toLowerCase();
  let turnsClipped = false;
  let truncated = false;
  let charsUsed = 0;
  const maxChars = input.max_chars;

  type Passage = {
    turn_index: number;
    role?: "user" | "assistant" | undefined;
    text: string;
    matched_query?: boolean | undefined;
  };

  const passages: Passage[] = [];

  if (input.turn_count === 0 && query) {
    for (const m of messages) {
      if (!m.message.text.toLowerCase().includes(query)) {
        continue;
      }
      const slice = truncateText(m.message.text, maxChars - charsUsed);
      if (slice.text.length === 0 && charsUsed >= maxChars) {
        truncated = true;
        break;
      }
      passages.push({
        turn_index: m.turnIndex,
        role: m.message.role as "user" | "assistant",
        text: slice.text,
        matched_query: true,
      });
      charsUsed += slice.text.length;
      if (slice.truncated) {
        truncated = true;
        break;
      }
    }
  } else {
    const byTurn = new Map<number, Passage[]>();
    for (const m of messages) {
      const role = m.message.role as "user" | "assistant";
      const matched = query ? m.message.text.toLowerCase().includes(query) : false;
      const entry: Passage = {
        turn_index: m.turnIndex,
        role,
        text: m.message.text,
        matched_query: matched || undefined,
      };
      const list = byTurn.get(m.turnIndex) ?? [];
      list.push(entry);
      byTurn.set(m.turnIndex, list);
    }
    const turnIndices = [...byTurn.keys()].sort((a, b) => a - b);
    const want = input.turn_count > 0 ? input.turn_count : 7;
    if (turnIndices.length > want) {
      turnsClipped = true;
    }
    const selectedTurns =
      input.turn_count === 0 && !query
        ? turnIndices.slice(-1)
        : turnIndices.slice(-want);

    const queryHits: Passage[] = [];
    const rest: Passage[] = [];
    for (const ti of selectedTurns) {
      for (const p of byTurn.get(ti) ?? []) {
        if (query && p.matched_query) {
          queryHits.push(p);
        } else {
          rest.push(p);
        }
      }
    }
    const ordered = query
      ? [...queryHits, ...rest]
      : selectedTurns.flatMap((ti) => byTurn.get(ti) ?? []);

    for (const p of ordered) {
      const budget = maxChars - charsUsed;
      if (budget <= 0) {
        truncated = true;
        break;
      }
      const slice = truncateText(p.text, budget);
      passages.push({ ...p, text: slice.text });
      charsUsed += slice.text.length;
      if (slice.truncated) {
        truncated = true;
        break;
      }
    }
  }

  const body = passages
    .map((p) => {
      const role = p.role ? `[${p.role}] ` : "";
      return `### Turn ${p.turn_index}\n${role}${p.text}`;
    })
    .join("\n\n");

  return {
    session_id: sessionId,
    title,
    passages,
    context_block: wrapUntrustedHistory(body || "(empty context)"),
    truncated,
    turns_clipped: turnsClipped,
    chars_used: charsUsed,
    turn_count_applied: input.turn_count,
  };
}

export async function getSession(host: McpToolHost, input: GetSessionInput) {
  await scan(host);
  const sessionId = resolveSessionFromInput(host.db, { session_id: input.session_id });
  const session = host.db.getSessionById(sessionId);
  if (!session) {
    throw new ToolInputError(`Session not found: ${sessionId}`);
  }
  const adapter = getProviderAdapter(session.provider);
  if (!adapter) {
    throw new ToolInputError(`No adapter for provider ${session.provider}`);
  }
  const parsed = await adapter.parseFile(session.filePath);
  const title = session.customTitle ?? session.title;
  const turns = parsed.turns;
  let page = turns;
  let next_cursor: string | undefined;

  if (input.turn !== undefined) {
    page = turns.filter((t) => t.index === input.turn);
  } else {
    const sorted = [...turns].sort((a, b) => b.index - a.index);
    const offset = decodeOffsetCursor(input.cursor);
    const slice = sorted.slice(offset, offset + input.turn_limit);
    if (offset + input.turn_limit < sorted.length) {
      next_cursor = encodeOffsetCursor(offset + input.turn_limit);
    }
    page = slice;
  }

  let totalChars = 0;
  let truncated = false;
  const outTurns: import("@session-hub/core").GetSessionOutput["turns"] = [];

  for (const t of page) {
    let userText = t.user?.text;
    let assistantText = t.assistant?.text;
    const summaries: string[] = [];
    for (const tc of t.toolCalls ?? []) {
      summaries.push(toolSummaryLine(tc, input.max_tool_chars));
    }

    const budget = input.max_chars - totalChars;
    if (budget <= 0) {
      truncated = true;
      break;
    }
    if (userText) {
      const s = truncateText(userText, Math.min(budget, userText.length));
      userText = s.text;
      if (s.truncated) {
        truncated = true;
      }
      totalChars += userText.length;
    }
    if (assistantText && !truncated) {
      const b2 = input.max_chars - totalChars;
      const s = truncateText(assistantText, Math.min(b2, assistantText.length));
      assistantText = s.text;
      if (s.truncated) {
        truncated = true;
      }
      totalChars += assistantText.length;
    }

    outTurns.push({
      turn_index: t.index,
      user_text: userText,
      assistant_text: assistantText,
      tool_summaries: summaries.length ? summaries : undefined,
      truncated: truncated || undefined,
    });
    if (truncated) {
      break;
    }
  }

  return {
    session_id: sessionId,
    title,
    turns: outTurns,
    next_cursor,
    truncated: truncated || undefined,
  };
}

export async function grepSessions(host: McpToolHost, input: GrepSessionsInput) {
  await scan(host);
  const result = await grepSessionsStream(host.db, {
    pattern: input.pattern,
    tool: input.tool,
    cwd: input.cwd,
    limit: input.limit,
    timeoutMs: host.scanTimeoutMs,
    filters: scanFiltersFromInput(input),
  });
  return {
    matches: result.matches,
    scanned_files: result.scanned_files,
    timed_out: result.timed_out,
    next_cursor: result.next_cursor,
  };
}

export async function getSessionChanges(host: McpToolHost, input: GetSessionChangesInput) {
  await scan(host);
  const sessionId = resolveSessionFromInput(host.db, input);
  const session = host.db.getSessionById(sessionId);
  if (!session) {
    throw new ToolInputError(`Session not found: ${sessionId}`);
  }

  const fileFilter = input.file
    ? normalizeFilePath(input.file, session.cwd)
    : undefined;

  const rows = host.db
    .getRawDb()
    .prepare(
      `SELECT turn_index, file_path, operation, additions, deletions
       FROM file_changes WHERE session_id = ?
       ORDER BY turn_index ASC`,
    )
    .all(sessionId) as {
    turn_index: number;
    file_path: string;
    operation: "create" | "edit" | "delete";
    additions: number;
    deletions: number;
  }[];

  const filtered = rows.filter((r) => {
    if (!fileFilter) {
      return true;
    }
    return (
      r.file_path === fileFilter ||
      matchesFileQuery(r.file_path, input.file!) ||
      matchesFileQuery(fileFilter, r.file_path)
    );
  });

  if (input.format === "summary") {
    return {
      session_id: sessionId,
      format: "summary" as const,
      files: filtered.map((r) => ({
        file_path: r.file_path,
        operation: r.operation,
        additions: r.additions,
        deletions: r.deletions,
        turn_index: r.turn_index,
      })),
    };
  }

  const adapter = getProviderAdapter(session.provider);
  if (!adapter) {
    throw new ToolInputError(`No adapter for provider ${session.provider}`);
  }
  const parsed = await adapter.parseFile(session.filePath);
  let charsUsed = 0;
  let truncated = false;
  const files: import("@session-hub/core").GetSessionChangesOutput["files"] = [];

  for (const row of filtered) {
    if (charsUsed >= input.max_chars) {
      truncated = true;
      break;
    }
    const turn = parsed.turns.find((t) => t.index === row.turn_index);
    let diffText = "";
    for (const tc of turn?.toolCalls ?? []) {
      const rebuilt = rebuildDiffFromToolCall(tc, session.cwd);
      if (!rebuilt) {
        continue;
      }
      const list = Array.isArray(rebuilt) ? rebuilt : [rebuilt];
      for (const item of list) {
        if (item.filePath === row.file_path || matchesFileQuery(item.filePath, row.file_path)) {
          diffText = item.unifiedDiff;
          break;
        }
      }
    }
    const budget = input.max_chars - charsUsed;
    const slice = truncateText(diffText || "(no diff reconstructed)", budget);
    charsUsed += slice.text.length;
    if (slice.truncated) {
      truncated = true;
    }
    files.push({
      file_path: row.file_path,
      operation: row.operation,
      additions: row.additions,
      deletions: row.deletions,
      turn_index: row.turn_index,
      diff: slice.text,
      truncated: slice.truncated || undefined,
    });
  }

  return {
    session_id: sessionId,
    format: "diff" as const,
    files,
    truncated: truncated || undefined,
  };
}

export async function getFileSessions(host: McpToolHost, input: GetFileSessionsInput) {
  await scan(host);
  const hits = host.db.getFileSessions(input.file, input.limit * 20);
  const filtered = hits.filter((h) => {
    if (input.tool && h.provider !== input.tool) {
      return false;
    }
    if (input.cwd) {
      const session = host.db.getSessionById(h.sessionId);
      const cwd = session?.cwd ?? "";
      if (!cwd.includes(input.cwd) && !matchesFileQuery(cwd, input.cwd)) {
        return false;
      }
    }
    return true;
  });

  const grouped = new Map<
    SessionId,
    {
      session_id: SessionId;
      title: string;
      provider: import("@session-hub/core").ProviderId;
      cwd?: string | undefined;
      last_modified: string;
      change_count: number;
      turn_indices: number[];
    }
  >();

  for (const h of filtered) {
    const session = host.db.getSessionById(h.sessionId);
    const existing = grouped.get(h.sessionId);
    if (existing) {
      existing.change_count += 1;
      if (!existing.turn_indices.includes(h.turnIndex)) {
        existing.turn_indices.push(h.turnIndex);
      }
    } else {
      grouped.set(h.sessionId, {
        session_id: h.sessionId,
        title: h.title,
        provider: h.provider,
        cwd: session?.cwd,
        last_modified: h.lastModified,
        change_count: 1,
        turn_indices: [h.turnIndex],
      });
    }
    if (grouped.size >= input.limit) {
      break;
    }
  }

  return {
    file_query: input.file,
    sessions: [...grouped.values()].slice(0, input.limit),
  };
}

export async function exportSessionMarkdownTool(
  host: McpToolHost,
  input: ExportSessionMarkdownInput,
) {
  await scan(host);
  const sessionId = resolveSessionFromInput(host.db, { session_id: input.session_id });
  const session = host.db.getSessionById(sessionId);
  if (!session) {
    throw new ToolInputError(`Session not found: ${sessionId}`);
  }
  const messages = host.db
    .getSessionMessages(sessionId)
    .map((m) => m.message);
  const fileChanges = host.db
    .getRawDb()
    .prepare(
      `SELECT turn_index, file_path, operation, additions, deletions
       FROM file_changes WHERE session_id = ? ORDER BY turn_index ASC`,
    )
    .all(sessionId)
    .map((r) => ({
      turnIndex: (r as { turn_index: number }).turn_index,
      filePath: (r as { file_path: string }).file_path,
      operation: (r as { operation: "create" | "edit" | "delete" }).operation,
      additions: (r as { additions: number }).additions,
      deletions: (r as { deletions: number }).deletions,
    }));
  const markdown = exportSessionMarkdown(session, messages, fileChanges);
  let wrote_path: string | undefined;
  if (input.output_path) {
    if (!host.writeToolsEnabled) {
      throw writeToolsDisabledError();
    }
    fs.mkdirSync(path.dirname(input.output_path), { recursive: true });
    fs.writeFileSync(input.output_path, markdown, "utf8");
    wrote_path = input.output_path;
  }
  return { session_id: sessionId, markdown, wrote_path };
}

function assertWriteTools(host: McpToolHost): void {
  if (!host.writeToolsEnabled) {
    throw writeToolsDisabledError();
  }
}

export async function renameSession(host: McpToolHost, input: RenameSessionInput) {
  assertWriteTools(host);
  const sessionId = resolveSessionFromInput(host.db, { session_id: input.session_id });
  const ok = host.db.updateSessionMeta(sessionId, { customTitle: input.title });
  if (!ok) {
    throw new ToolInputError(`Session not found: ${sessionId}`);
  }
  return { session_id: sessionId, ok: true as const, title: input.title };
}

export async function pinSession(host: McpToolHost, input: PinSessionInput) {
  assertWriteTools(host);
  const sessionId = resolveSessionFromInput(host.db, { session_id: input.session_id });
  const ok = host.db.updateSessionMeta(sessionId, { pinned: input.pinned });
  if (!ok) {
    throw new ToolInputError(`Session not found: ${sessionId}`);
  }
  return { session_id: sessionId, ok: true as const, pinned: input.pinned };
}

export async function hideSession(host: McpToolHost, input: HideSessionInput) {
  assertWriteTools(host);
  const sessionId = resolveSessionFromInput(host.db, { session_id: input.session_id });
  const ok = host.db.updateSessionMeta(sessionId, { hidden: input.hidden });
  if (!ok) {
    throw new ToolInputError(`Session not found: ${sessionId}`);
  }
  return { session_id: sessionId, ok: true as const, hidden: input.hidden };
}

export async function executeMcpTool(
  host: McpToolHost,
  name: McpExtendedToolName,
  input: unknown,
): Promise<unknown> {
  const schema = McpToolInputSchemas[name];
  const parsed = schema.parse(input);
  switch (name) {
    case "list_recent_sessions":
      return listRecentSessions(host, parsed as ListRecentSessionsInput);
    case "search_sessions":
      return searchSessions(host, parsed as SearchSessionsInput);
    case "get_context":
      return getContext(host, parsed as GetContextInput);
    case "get_session":
      return getSession(host, parsed as GetSessionInput);
    case "grep_sessions":
      return grepSessions(host, parsed as GrepSessionsInput);
    case "get_session_changes":
      return getSessionChanges(host, parsed as GetSessionChangesInput);
    case "get_file_sessions":
      return getFileSessions(host, parsed as GetFileSessionsInput);
    case "export_session_markdown":
      return exportSessionMarkdownTool(host, parsed as ExportSessionMarkdownInput);
    case "rename_session":
      return renameSession(host, parsed as RenameSessionInput);
    case "pin_session":
      return pinSession(host, parsed as PinSessionInput);
    case "hide_session":
      return hideSession(host, parsed as HideSessionInput);
    default:
      throw new ToolInputError(`Unknown tool: ${name as string}`);
  }
}