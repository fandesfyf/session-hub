import fs from "node:fs";

import {
  type FileChangeRecord,
  type GetContextOutput,
  type GetSessionChangesOutput,
  type GetSessionOutput,
  type GrepSessionsOutput,
  type ProviderId,
  type SearchSessionsOutput,
  type SessionId,
  type SessionIdResolution,
  getProviderAdapter,
  likePatternContains,
  rebuildDiffFromToolCall,
  streamJsonlFile,
  type SessionHubDatabase,
  type NormalizedMessage,
} from "@session-hub/core";

import { findLastSession } from "./session-resolve.js";
import { toWireAnchor, toWireFreshness } from "./wire.js";

const CONTEXT_UNTRUSTED_PREFIX =
  '<session_history untrusted="true">\n';
const CONTEXT_UNTRUSTED_SUFFIX = "\n</session_history>";

function assertPositiveLimit(limit: number, label = "limit"): number {
  if (!Number.isFinite(limit) || limit < 1) {
    throw new Error(`${label} must be a positive integer`);
  }
  return Math.floor(limit);
}

function truncateText(
  text: string,
  max: number,
): { text: string; truncated: boolean } {
  if (max <= 0) {
    return { text: "", truncated: text.length > 0 };
  }
  if (text.length <= max) {
    return { text, truncated: false };
  }
  return { text: `${text.slice(0, max)}…`, truncated: true };
}

export type SessionFacetsWire = {
  total_sessions: number;
  by_provider: Record<
    string,
    { count: number; models: Record<string, number> }
  >;
  by_project: Array<{ key: string; path: string; count: number }>;
};

function projectDisplayKey(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) {
    return "（无项目路径）";
  }
  const parts = trimmed.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] ?? trimmed;
}

export function getSessionFacets(
  db: SessionHubDatabase,
  params: {
    tool?: ProviderId | undefined;
    cwd?: string | undefined;
    includeHidden?: boolean | undefined;
  } = {},
): SessionFacetsWire {
  const clauses: string[] = [];
  const bind: unknown[] = [];
  if (!params.includeHidden) {
    clauses.push("hidden = 0");
  }
  if (params.tool) {
    clauses.push("provider = ?");
    bind.push(params.tool);
  }
  if (params.cwd) {
    const pat = likePatternContains(params.cwd);
    clauses.push(
      "(cwd LIKE ? ESCAPE '\\' OR project_path LIKE ? ESCAPE '\\' OR canonical_project_path LIKE ? ESCAPE '\\')",
    );
    bind.push(pat, pat, pat);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

  const providerRows = db
    .getRawDb()
    .prepare(
      `SELECT provider, COUNT(*) AS cnt FROM sessions ${where} GROUP BY provider`,
    )
    .all(...bind) as { provider: string; cnt: number }[];

  const modelClauses = [...clauses];
  for (let i = 0; i < modelClauses.length; i += 1) {
    modelClauses[i] = modelClauses[i]!
      .replace(/^hidden/, "s.hidden")
      .replace(/^provider/, "s.provider")
      .replace(/\(cwd LIKE/, "(s.cwd LIKE");
  }
  const modelWhere =
    modelClauses.length > 0 ? `WHERE ${modelClauses.join(" AND ")}` : "";
  const modelRows = db
    .getRawDb()
    .prepare(
      `SELECT s.provider AS provider,
              CASE
                WHEN s.models_used IS NULL OR s.models_used = '' OR s.models_used = '[]'
                THEN '（未知模型）'
                ELSE COALESCE(json_extract(s.models_used, '$[0]'), '（未知模型）')
              END AS model,
              COUNT(*) AS cnt
       FROM sessions s
       ${modelWhere}
       GROUP BY s.provider, model`,
    )
    .all(...bind) as { provider: string; model: string; cnt: number }[];

  const by_provider: SessionFacetsWire["by_provider"] = {};
  let total_sessions = 0;
  for (const r of providerRows) {
    total_sessions += r.cnt;
    by_provider[r.provider] = { count: r.cnt, models: {} };
  }
  for (const r of modelRows) {
    const bucket = by_provider[r.provider] ?? {
      count: 0,
      models: {},
    };
    bucket.models[r.model] = r.cnt;
    by_provider[r.provider] = bucket;
  }
  if (total_sessions === 0) {
    total_sessions = db.countSessions({
      tool: params.tool,
      cwd: params.cwd,
      includeHidden: params.includeHidden,
    });
  }

  const projectRows = db
    .getRawDb()
    .prepare(
      `SELECT COALESCE(NULLIF(trim(cwd), ''), NULLIF(trim(canonical_project_path), ''), NULLIF(trim(project_path), '')) AS path,
              COUNT(*) AS cnt
       FROM sessions
       ${where}
       GROUP BY path`,
    )
    .all(...bind) as { path: string | null; cnt: number }[];

  const byProjectMap = new Map<string, { path: string; count: number }>();
  for (const r of projectRows) {
    const path = r.path ?? "";
    const key = projectDisplayKey(path);
    const prev = byProjectMap.get(key);
    if (prev) {
      prev.count += r.cnt;
      if (path && path.length > prev.path.length) {
        prev.path = path;
      }
    } else {
      byProjectMap.set(key, { path: path || key, count: r.cnt });
    }
  }
  const by_project = [...byProjectMap.entries()]
    .map(([key, v]) => ({ key, path: v.path, count: v.count }))
    .sort((a, b) => a.key.localeCompare(b.key));

  return { total_sessions, by_provider, by_project };
}

export function listSessions(
  db: SessionHubDatabase,
  params: {
    tool?: ProviderId | undefined;
    cwd?: string | undefined;
    limit?: number | undefined;
    offset?: number | undefined;
    includeHidden?: boolean | undefined;
  },
): {
  sessions: SearchSessionsOutput["sessions"];
  index_freshness: SearchSessionsOutput["index_freshness"];
  total_count: number;
  has_more: boolean;
  next_offset?: number | undefined;
  facets: SessionFacetsWire;
} {
  const limit = assertPositiveLimit(params.limit ?? 20);
  const offset = Math.max(0, params.offset ?? 0);
  const total_count = db.countSessions({
    tool: params.tool,
    cwd: params.cwd,
    includeHidden: params.includeHidden,
  });
  const facets = getSessionFacets(db, {
    tool: params.tool,
    cwd: params.cwd,
    includeHidden: params.includeHidden,
  });

  if (!params.includeHidden) {
    const slice = db
      .listRecentSessions({
        tool: params.tool,
        cwd: params.cwd,
        limit: limit + 1,
        offset,
      })
      .map(toWireAnchor);
    const has_more = slice.length > limit;
    const sessions = has_more ? slice.slice(0, limit) : slice;
    const out: ReturnType<typeof listSessions> = {
      sessions,
      index_freshness: toWireFreshness(db.getIndexFreshness()),
      total_count,
      has_more,
      facets,
    };
    if (has_more) {
      out.next_offset = offset + limit;
    }
    return out;
  }

  const clauses: string[] = ["1=1"];
  const bind: unknown[] = [];
  if (params.tool) {
    clauses.push("provider = ?");
    bind.push(params.tool);
  }
  if (params.cwd) {
    const pat = likePatternContains(params.cwd);
    clauses.push(
      "(cwd LIKE ? ESCAPE '\\' OR project_path LIKE ? ESCAPE '\\' OR canonical_project_path LIKE ? ESCAPE '\\')",
    );
    bind.push(pat, pat, pat);
  }
  bind.push(limit + 1, offset);
  const rows = db
    .getRawDb()
    .prepare(
      `SELECT session_id, provider, title, custom_title, cwd, last_modified, models_used
       FROM sessions WHERE ${clauses.join(" AND ")}
       ORDER BY pinned DESC, last_modified DESC LIMIT ? OFFSET ?`,
    )
    .all(...bind) as {
    session_id: string;
    provider: string;
    title: string;
    custom_title: string | null;
    cwd: string | null;
    last_modified: string;
    models_used: string | null;
  }[];

  const has_more = rows.length > limit;
  const slice = has_more ? rows.slice(0, limit) : rows;
  const sessions = slice.map((r) =>
    toWireAnchor({
      sessionId: r.session_id as SessionId,
      provider: r.provider as ProviderId,
      title: r.custom_title ?? r.title,
      cwd: r.cwd ?? undefined,
      lastModified: r.last_modified,
      model: parseModels(r.models_used)[0],
    }),
  );

  const out: ReturnType<typeof listSessions> = {
    sessions,
    index_freshness: toWireFreshness(db.getIndexFreshness()),
    total_count,
    has_more,
    facets,
  };
  if (has_more) {
    out.next_offset = offset + limit;
  }
  return out;
}

function parseModels(raw: string | null): string[] {
  if (!raw) {
    return [];
  }
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function searchSessions(
  db: SessionHubDatabase,
  params: {
    query: string;
    mode: "quick" | "deep";
    tool?: ProviderId | undefined;
    cwd?: string | undefined;
    timeframe?: string | undefined;
    limit?: number | undefined;
    cursor?: string | undefined;
  },
): SearchSessionsOutput {
  const limit = assertPositiveLimit(params.limit ?? 10);
  const freshness = toWireFreshness(db.getIndexFreshness());

  const runQuick = () =>
    db.searchQuick({
      query: params.query,
      tool: params.tool,
      cwd: params.cwd,
      timeframe: params.timeframe,
      limit,
      cursor: params.cursor,
    });

  if (params.mode === "quick") {
    const quick = runQuick();
    if (quick.sessions.length > 0) {
      return {
        sessions: quick.sessions.map(toWireAnchor),
        mode: "quick",
        next_cursor: quick.nextCursor,
        index_freshness: freshness,
      };
    }
    return {
      sessions: [],
      mode: "quick",
      hint: "未在标题和快速索引中命中，可切换到 Deep 模式扫描全部消息正文。",
      index_freshness: freshness,
    };
  }

  const deep = searchDeep(db, params);
  return {
    sessions: deep.sessions,
    mode: "deep",
    next_cursor: deep.nextCursor,
    index_freshness: freshness,
  };
}

function searchDeep(
  db: SessionHubDatabase,
  params: {
    query: string;
    tool?: ProviderId | undefined;
    cwd?: string | undefined;
    timeframe?: string | undefined;
    limit?: number | undefined;
    cursor?: string | undefined;
  },
): {
  sessions: SearchSessionsOutput["sessions"];
  nextCursor?: string | undefined;
} {
  const limit = assertPositiveLimit(params.limit ?? 10);
  const offset = decodeOffsetCursor(params.cursor);
  const pat = likePatternContains(params.query.trim());
  const clauses: string[] = ["s.hidden = 0"];
  const bind: unknown[] = [];
  if (params.tool) {
    clauses.push("s.provider = ?");
    bind.push(params.tool);
  }
  if (params.cwd) {
    const cp = likePatternContains(params.cwd);
    clauses.push(
      "(s.cwd LIKE ? ESCAPE '\\' OR s.project_path LIKE ? ESCAPE '\\')",
    );
    bind.push(cp, cp);
  }
  if (params.timeframe) {
    const since = parseTimeframeSince(params.timeframe);
    if (since) {
      clauses.push("s.last_modified >= ?");
      bind.push(since);
    }
  }

  const matchClause = `(
    EXISTS (
      SELECT 1 FROM messages m
      WHERE m.session_id = s.session_id AND m.text LIKE ? ESCAPE '\\'
    )
    OR s.title LIKE ? ESCAPE '\\'
  )`;

  const rows = db
    .getRawDb()
    .prepare(
      `SELECT s.session_id, s.provider, s.title, s.custom_title, s.cwd,
              s.last_modified, s.models_used,
              COALESCE(
                (SELECT substr(m2.text, 1, 120) FROM messages m2
                 WHERE m2.session_id = s.session_id
                   AND m2.text LIKE ? ESCAPE '\\'
                 ORDER BY m2.seq ASC LIMIT 1),
                substr(s.title, 1, 120)
              ) AS preview
       FROM sessions s
       WHERE ${matchClause}
         AND ${clauses.join(" AND ")}
       ORDER BY s.last_modified DESC
       LIMIT ? OFFSET ?`,
    )
    .all(pat, pat, pat, ...bind, limit + 1, offset) as SearchRow[];

  return packageSearch(rows, limit, offset);
}

interface SearchRow {
  session_id: string;
  provider: string;
  title: string;
  custom_title: string | null;
  cwd: string | null;
  last_modified: string;
  models_used: string | null;
  preview: string | null;
}

function packageSearch(
  rows: SearchRow[],
  limit: number,
  offset: number,
): {
  sessions: SearchSessionsOutput["sessions"];
  nextCursor?: string | undefined;
} {
  const hasMore = rows.length > limit;
  const slice = hasMore ? rows.slice(0, limit) : rows;
  const sessions = slice.map((r) =>
    toWireAnchor({
      sessionId: r.session_id as SessionId,
      provider: r.provider as ProviderId,
      title: r.custom_title ?? r.title,
      cwd: r.cwd ?? undefined,
      lastModified: r.last_modified,
      preview: r.preview ?? undefined,
      model: parseModels(r.models_used)[0],
    }),
  );
  const result: {
    sessions: SearchSessionsOutput["sessions"];
    nextCursor?: string | undefined;
  } = { sessions };
  if (hasMore) {
    result.nextCursor = encodeOffsetCursor(offset + limit);
  }
  return result;
}

export function resolveTargetSession(
  db: SessionHubDatabase,
  input: {
    session_id?: string | undefined;
    tool?: ProviderId | undefined;
    which?: "last" | undefined;
    cwd?: string | undefined;
    exclude_session_id?: string | undefined;
  },
): SessionIdResolution {
  if (input.session_id) {
    return db.resolveSessionId(input.session_id, input.tool);
  }
  if (input.which === "last" && input.tool) {
    const id = findLastSession(db, {
      tool: input.tool,
      cwd: input.cwd,
      excludeSessionId: input.exclude_session_id,
    });
    if (!id) {
      return { error: `No recent session for tool ${input.tool}` };
    }
    return { sessionId: id };
  }
  return { error: "Provide session_id or { tool, which: \"last\" }" };
}

export function buildContext(
  db: SessionHubDatabase,
  sessionId: SessionId,
  params: {
    query?: string | undefined;
    turn_count?: number | undefined;
    max_chars?: number | undefined;
  },
): GetContextOutput {
  const session = db.getSessionById(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }
  const rows = db.getSessionMessages(sessionId);
  const turnCount = params.turn_count ?? 7;
  const maxChars = params.max_chars ?? 8000;
  const query = params.query?.trim().toLowerCase();

  const byTurn = groupIndexedMessagesByTurn(rows);
  const turnIndices = [...byTurn.keys()].sort((a, b) => b - a);

  let selectedTurns =
    turnCount === 0 ? turnIndices : turnIndices.slice(0, turnCount);

  if (query && turnCount === 0) {
    selectedTurns = turnIndices.filter((ti) => turnMatchesQuery(byTurn.get(ti)!, query));
  }

  const passages: GetContextOutput["passages"] = [];
  let charsUsed = 0;
  let truncated = false;
  const qMatched: typeof passages = [];

  for (const ti of selectedTurns.sort((a, b) => a - b)) {
    const block = byTurn.get(ti)!;
    for (const part of block) {
      const budget = maxChars - charsUsed;
      if (budget <= 0) {
        truncated = true;
        break;
      }
      const matched = query ? part.text.toLowerCase().includes(query) : false;
      const slice = truncateText(part.text, budget);
      const entry = {
        turn_index: ti,
        role: part.role,
        text: slice.text,
        matched_query: matched || undefined,
      };
      charsUsed += slice.text.length;
      if (matched && query) {
        qMatched.push(entry);
      } else {
        passages.push(entry);
      }
      if (slice.truncated) {
        truncated = true;
        break;
      }
    }
    if (truncated) {
      break;
    }
  }

  const ordered = query ? [...qMatched, ...passages] : passages;
  const turnsClipped = turnCount > 0 && turnIndices.length > turnCount;

  const body = ordered
    .map((p) => `### Turn ${p.turn_index} (${p.role ?? "?"})\n${p.text}`)
    .join("\n\n");
  const context_block = `${CONTEXT_UNTRUSTED_PREFIX}${body}${CONTEXT_UNTRUSTED_SUFFIX}`;

  return {
    session_id: sessionId,
    title: session.customTitle ?? session.title,
    passages: ordered,
    context_block,
    truncated,
    turns_clipped: turnsClipped,
    chars_used: charsUsed,
    turn_count_applied: selectedTurns.length,
  };
}

function turnMatchesQuery(
  parts: { role: "user" | "assistant"; text: string }[],
  query: string,
): boolean {
  return parts.some((p) => p.text.toLowerCase().includes(query));
}

function groupIndexedMessagesByTurn(
  rows: Array<{ turnIndex: number; message: NormalizedMessage }>,
): Map<number, { role: "user" | "assistant"; text: string }[]> {
  const map = new Map<number, { role: "user" | "assistant"; text: string }[]>();
  for (const row of rows) {
    if (row.message.role !== "user" && row.message.role !== "assistant") {
      continue;
    }
    const list = map.get(row.turnIndex) ?? [];
    list.push({ role: row.message.role, text: row.message.text });
    map.set(row.turnIndex, list);
  }
  return map;
}

export function getSessionPage(
  db: SessionHubDatabase,
  sessionId: SessionId,
  params: {
    turn?: number | undefined;
    cursor?: string | undefined;
    max_chars?: number | undefined;
    turn_limit?: number | undefined;
    max_tool_chars?: number | undefined;
  },
): GetSessionOutput {
  const session = db.getSessionById(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }
  const rows = db.getSessionMessages(sessionId);
  const byTurn = groupIndexedMessagesByTurn(rows);
  let turnIndices = [...byTurn.keys()].sort((a, b) => b - a);

  if (params.turn !== undefined) {
    turnIndices = turnIndices.includes(params.turn) ? [params.turn] : [];
  }

  const turnLimit = params.turn_limit ?? 10;
  const offset = decodeOffsetCursor(params.cursor);
  const pageTurns = turnIndices.slice(offset, offset + turnLimit + 1);
  const hasMore = pageTurns.length > turnLimit;
  const slice = hasMore ? pageTurns.slice(0, turnLimit) : pageTurns;

  const maxChars = params.max_chars ?? 8000;
  const maxToolChars = params.max_tool_chars ?? 800;
  const toolSummariesByTurn = buildToolSummariesByTurn(rows, maxToolChars);
  let budget = maxChars;
  let truncated = false;
  const turns: GetSessionOutput["turns"] = [];

  for (const ti of slice.sort((a, b) => a - b)) {
    const parts = byTurn.get(ti) ?? [];
    const user = parts.find((p) => p.role === "user");
    const assistant = parts.find((p) => p.role === "assistant");
    let userText = user?.text;
    let assistantText = assistant?.text;
    if (userText && userText.length > budget) {
      userText = `${userText.slice(0, budget)}…`;
      truncated = true;
      budget = 0;
    } else if (userText) {
      budget -= userText.length;
    }
    if (assistantText && budget > 0 && assistantText.length > budget) {
      assistantText = `${assistantText.slice(0, budget)}…`;
      truncated = true;
      budget = 0;
    } else if (assistantText) {
      budget -= assistantText.length;
    }

    const toolSummaries = toolSummariesByTurn.get(ti) ?? [];

    const turnRows = rows.filter((r) => r.turnIndex === ti);
    const userMsg = turnRows.find((r) => r.message.role === "user")?.message;
    const assistantMsg = turnRows.find((r) => r.message.role === "assistant")
      ?.message;
    const timestamp =
      assistantMsg?.timestamp ?? userMsg?.timestamp ?? undefined;
    const model = assistantMsg?.model ?? undefined;

    turns.push({
      turn_index: ti,
      user_text: userText,
      assistant_text: assistantText,
      tool_summaries: toolSummaries.length > 0 ? toolSummaries : undefined,
      truncated: truncated || undefined,
      timestamp,
      model,
    });
  }

  const totalTurns = turnIndices.length;
  let durationMs: number | undefined;
  if (session.startTime && session.endTime) {
    const a = Date.parse(session.startTime);
    const b = Date.parse(session.endTime);
    if (!Number.isNaN(a) && !Number.isNaN(b) && b >= a) {
      durationMs = b - a;
    }
  } else if (session.startTime && session.lastModified) {
    const a = Date.parse(session.startTime);
    const b = Date.parse(session.lastModified);
    if (!Number.isNaN(a) && !Number.isNaN(b) && b >= a) {
      durationMs = b - a;
    }
  }

  const messageCount = (session.userMessages ?? 0) + (session.aiMessages ?? 0);

  const out: GetSessionOutput = {
    session_id: sessionId,
    title: session.customTitle ?? session.title,
    turns,
    truncated: truncated || undefined,
    meta: {
      cwd: session.cwd,
      provider: session.provider,
      start_time: session.startTime,
      end_time: session.endTime,
      last_modified: session.lastModified,
      total_turns: totalTurns > 0 ? totalTurns : undefined,
      duration_ms: durationMs,
      files_changed: session.filesChanged > 0 ? session.filesChanged : undefined,
      message_count: messageCount > 0 ? messageCount : undefined,
      input_tokens: session.inputTokens > 0 ? session.inputTokens : undefined,
      output_tokens: session.outputTokens > 0 ? session.outputTokens : undefined,
      cache_read_tokens:
        session.cacheReadTokens > 0 ? session.cacheReadTokens : undefined,
      cache_creation_tokens:
        session.cacheCreationTokens > 0 ? session.cacheCreationTokens : undefined,
      total_cost: session.totalCost,
      models_used: session.modelsUsed?.length ? session.modelsUsed : undefined,
    },
  };
  if (hasMore) {
    out.next_cursor = encodeOffsetCursor(offset + turnLimit);
  }
  return out;
}

function buildToolSummariesByTurn(
  rows: Array<{ turnIndex: number; message: NormalizedMessage }>,
  maxToolChars: number,
): Map<number, string[]> {
  const map = new Map<number, string[]>();
  for (const r of rows) {
    const tj = r.message.tokensJson;
    if (!tj) {
      continue;
    }
    try {
      const parsed = JSON.parse(tj) as { tools?: { name?: string }[] };
      if (!Array.isArray(parsed.tools) || parsed.tools.length === 0) {
        continue;
      }
      const lines = map.get(r.turnIndex) ?? [];
      for (const t of parsed.tools) {
        const name = t.name ?? "tool";
        const line = `[tool] ${name}`;
        lines.push(
          line.length > maxToolChars
            ? `${line.slice(0, maxToolChars)}…`
            : line,
        );
      }
      map.set(r.turnIndex, lines);
    } catch {
      /* ignore */
    }
  }
  return map;
}

export async function grepSessions(
  db: SessionHubDatabase,
  params: {
    pattern: string;
    tool?: ProviderId | undefined;
    cwd?: string | undefined;
    limit?: number | undefined;
  },
): Promise<GrepSessionsOutput> {
  const limit = assertPositiveLimit(params.limit ?? 50);
  const clauses = ["hidden = 0"];
  const bind: unknown[] = [];
  if (params.tool) {
    clauses.push("provider = ?");
    bind.push(params.tool);
  }
  if (params.cwd) {
    const pat = likePatternContains(params.cwd);
    clauses.push(
      "(cwd LIKE ? ESCAPE '\\' OR project_path LIKE ? ESCAPE '\\')",
    );
    bind.push(pat, pat);
  }

  const sessions = db
    .getRawDb()
    .prepare(
      `SELECT session_id, title, custom_title, file_path, last_modified
       FROM sessions WHERE ${clauses.join(" AND ")}
       ORDER BY last_modified DESC`,
    )
    .all(...bind) as {
    session_id: string;
    title: string;
    custom_title: string | null;
    file_path: string;
    last_modified: string;
  }[];

  let regex: RegExp | undefined;
  try {
    regex = new RegExp(params.pattern, "i");
  } catch {
    regex = undefined;
  }
  const literal = params.pattern.toLowerCase();

  const matches: GrepSessionsOutput["matches"] = [];
  let scannedFiles = 0;
  const deadline = Date.now() + 30_000;

  for (const s of sessions) {
    if (matches.length >= limit) {
      break;
    }
    if (Date.now() > deadline) {
      return { matches, scanned_files: scannedFiles, timed_out: true };
    }
    if (!fs.existsSync(s.file_path)) {
      continue;
    }
    scannedFiles += 1;
    let lineNumber = 0;
    await streamJsonlFile(s.file_path, async (value) => {
      lineNumber += 1;
      if (matches.length >= limit) {
        return;
      }
      const text = JSON.stringify(value);
      const hit = regex
        ? regex.test(text)
        : text.toLowerCase().includes(literal);
      if (hit) {
        matches.push({
          session_id: s.session_id as SessionId,
          title: s.custom_title ?? s.title,
          file_path: s.file_path,
          line_number: lineNumber,
          snippet: text.slice(0, 200),
          last_modified: s.last_modified,
        });
      }
    });
  }

  return { matches, scanned_files: scannedFiles };
}

export async function getSessionChanges(
  db: SessionHubDatabase,
  sessionId: SessionId,
  params: {
    file?: string | undefined;
    format: "summary" | "diff";
    max_chars?: number | undefined;
  },
): Promise<GetSessionChangesOutput> {
  const session = db.getSessionById(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  const rows = listFileChangesDb(db, sessionId, params.file);
  let truncated = false;
  const maxChars = params.max_chars ?? 8000;
  let used = 0;

  if (params.format === "summary") {
    const files = rows.map((r) => ({
      file_path: r.file_path,
      operation: r.operation,
      additions: r.additions,
      deletions: r.deletions,
      turn_index: r.turn_index,
    }));
    return { session_id: sessionId, format: "summary", files };
  }

  const files: GetSessionChangesOutput["files"] = [];
  const adapter = getProviderAdapter(session.provider);
  let turns;
  if (!session.sourceMissing && adapter && fs.existsSync(session.filePath)) {
    try {
      turns = (await adapter.parseFile(session.filePath)).turns;
    } catch {
      turns = undefined;
    }
  }

  for (const r of rows) {
    let diffText = `--- ${r.file_path}\n+++ ${r.file_path}\n@@ summary +${r.additions}/-${r.deletions} @@\n`;
    if (turns) {
      const turn = turns.find((t) => t.index === r.turn_index);
      if (turn?.toolCalls) {
        for (const tc of turn.toolCalls) {
          const rebuilt = rebuildDiffFromToolCall(tc, session.cwd);
          if (rebuilt) {
            const list = Array.isArray(rebuilt) ? rebuilt : [rebuilt];
            const match = list.find((d) => d.filePath === r.file_path);
            if (match?.unifiedDiff) {
              diffText = match.unifiedDiff;
              break;
            }
          }
        }
      }
    }
    used += diffText.length;
    if (used > maxChars) {
      truncated = true;
      break;
    }
    files.push({
      file_path: r.file_path,
      operation: r.operation,
      additions: r.additions,
      deletions: r.deletions,
      turn_index: r.turn_index,
      diff: diffText,
      truncated: truncated || undefined,
    });
  }

  return {
    session_id: sessionId,
    format: "diff",
    files,
    truncated: truncated || undefined,
  };
}

function listFileChangesDb(
  db: SessionHubDatabase,
  sessionId: SessionId,
  fileFilter?: string,
): Array<{
  file_path: string;
  operation: FileChangeRecord["operation"];
  additions: number;
  deletions: number;
  turn_index: number;
}> {
  const clauses = ["session_id = ?"];
  const bind: unknown[] = [sessionId];
  if (fileFilter) {
    clauses.push("file_path LIKE ? ESCAPE '\\'");
    bind.push(likePatternContains(fileFilter));
  }
  return db
    .getRawDb()
    .prepare(
      `SELECT file_path, operation, additions, deletions, turn_index
       FROM file_changes WHERE ${clauses.join(" AND ")}
       ORDER BY turn_index ASC`,
    )
    .all(...bind) as Array<{
    file_path: string;
    operation: FileChangeRecord["operation"];
    additions: number;
    deletions: number;
    turn_index: number;
  }>;
}

export function getFileTimeline(
  db: SessionHubDatabase,
  file: string,
  params: {
    tool?: ProviderId | undefined;
    cwd?: string | undefined;
    limit?: number | undefined;
  },
): {
  file_query: string;
  sessions: Array<{
    session_id: SessionId;
    title: string;
    provider: ProviderId;
    cwd?: string | undefined;
    last_modified: string;
    change_count: number;
    turn_indices?: number[] | undefined;
  }>;
} {
  const sessionLimit = Math.min(Math.max(1, params.limit ?? 200), 5_000);
  const hitRowLimit = Math.min(sessionLimit * 40, 50_000);
  const hits = db.getFileSessions(file, hitRowLimit);
  const grouped = new Map<
    string,
    {
      session_id: SessionId;
      title: string;
      provider: ProviderId;
      last_modified: string;
      turns: number[];
    }
  >();

  for (const h of hits) {
    if (params.tool && h.provider !== params.tool) {
      continue;
    }
    const g = grouped.get(h.sessionId) ?? {
      session_id: h.sessionId,
      title: h.title,
      provider: h.provider,
      last_modified: h.lastModified,
      turns: [],
    };
    g.turns.push(h.turnIndex);
    if (h.lastModified > g.last_modified) {
      g.last_modified = h.lastModified;
    }
    grouped.set(h.sessionId, g);
  }

  let sessions = [...grouped.values()].map((g) => ({
    session_id: g.session_id,
    title: g.title,
    provider: g.provider,
    cwd: undefined as string | undefined,
    last_modified: g.last_modified,
    change_count: g.turns.length,
    turn_indices: [...new Set(g.turns)].sort((a, b) => a - b),
  }));

  if (params.cwd) {
    const needle = params.cwd.toLowerCase();
    sessions = sessions.filter((s) => {
      const row = db.getSessionById(s.session_id);
      const cwd = row?.cwd ?? row?.projectPath ?? "";
      return cwd.toLowerCase().includes(needle);
    });
    sessions = sessions.map((s) => ({
      ...s,
      cwd: db.getSessionById(s.session_id)?.cwd,
    }));
  }

  sessions.sort((a, b) => (a.last_modified < b.last_modified ? 1 : -1));

  return {
    file_query: file,
    sessions: sessions.slice(0, sessionLimit),
  };
}

export function encodeOffsetCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset }), "utf8").toString("base64url");
}

function decodeOffsetCursor(cursor: string | undefined): number {
  if (!cursor) {
    return 0;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { o?: number };
    return typeof parsed.o === "number" && parsed.o >= 0 ? parsed.o : 0;
  } catch {
    return 0;
  }
}

function parseTimeframeSince(tf: string): string | undefined {
  const m = /^(\d+)(m|h|d)$/i.exec(tf.trim());
  if (!m) {
    return undefined;
  }
  const n = Number.parseInt(m[1]!, 10);
  const unit = m[2]!.toLowerCase();
  const ms =
    unit === "m" ? n * 60_000 : unit === "h" ? n * 3_600_000 : n * 86_400_000;
  return new Date(Date.now() - ms).toISOString();
}