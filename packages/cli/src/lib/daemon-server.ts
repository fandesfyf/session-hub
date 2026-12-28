import crypto from "node:crypto";
import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { URL } from "node:url";

import {
  DAEMON_ROUTES,
  ListSessionsQuerySchema,
  SCHEMA_VERSION,
  SearchSessionsRequestSchema,
  UsageQuerySchema,
  runIncrementalScan,
  resolveDbPath,
  clearDaemonEndpointIfPid,
  DEFAULT_QUOTA_FETCH_PROVIDERS,
  listQuotaSnapshotsForUsage,
  QuotaRefreshRequestSchema,
  recordQuotaRefreshResults,
  refreshProviderQuotas,
  writeDaemonEndpoint,
  type ProviderId,
  type SessionHubDatabase,
  type SessionId,
} from "@session-hub/core";

import fs from "node:fs";
import nodePath from "node:path";

import {
  archiveSessionJsonl,
  resolveDataDir,
  resolveSessionJsonlArchivePath,
  exportSessionMarkdown,
  forkSessionFromTurn,
  importSessionMarkdown,
} from "@session-hub/core";

import { BackgroundIndexer } from "./bg-indexer.js";
import { createDataRevisionTracker } from "./data-revision.js";
import {
  buildContext,
  getFileTimeline,
  getSessionChanges,
  getSessionPage,
  grepSessions,
  listSessions,
  resolveTargetSession,
  searchSessions,
} from "./queries.js";
import { executeApplyChange } from "./daemon-apply.js";
import { executeConvert } from "./daemon-convert.js";
import { requireSessionId } from "./session-resolve.js";
import { toWireFreshness } from "./wire.js";

export interface DaemonReadyInfo {
  host: string;
  port: number;
  token: string;
  pid: number;
}

export interface DaemonServerOptions {
  db: SessionHubDatabase;
  port?: number | undefined;
  token?: string | undefined;
  watch?: boolean | undefined;
  version?: string | undefined;
  commit?: string | undefined;
  build_date?: string | undefined;
  onReady?: (info: DaemonReadyInfo) => void | undefined;
}

export interface RunningDaemon {
  server: http.Server;
  token: string;
  port: number;
  close: () => Promise<void>;
}

export class HttpReplyError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpReplyError";
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const raw = await readBody(req);
  if (!raw.trim()) {
    return {};
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new HttpReplyError(400, "bad_request", "Invalid JSON body");
  }
}

function badRequest(message: string): never {
  throw new HttpReplyError(400, "bad_request", message);
}

function notFound(message: string): never {
  throw new HttpReplyError(404, "not_found", message);
}

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function unauthorized(res: ServerResponse): void {
  sendJson(res, 401, {
    ok: false,
    error: { code: "unauthorized", message: "Missing or invalid Bearer token" },
  });
}

export async function startDaemon(
  options: DaemonServerOptions,
): Promise<RunningDaemon> {
  const host = "127.0.0.1";
  const token = options.token ?? crypto.randomBytes(24).toString("hex");
  const startedAt = Date.now();
  const version = options.version ?? "0.0.0";
  const commit = options.commit;
  const build_date = options.build_date;
  let watcherEnabled = false;
  const dataRevision = createDataRevisionTracker();
  const bgIndexer = new BackgroundIndexer(options.db, {
    enabled: Boolean(options.watch),
    onDataWritten: (n) => dataRevision.bumpIf(n > 0),
  });

  const quotaState: {
    quotaRefreshInFlight?:
      | Promise<{ results: unknown; quota_snapshots: unknown }>
      | undefined;
  } = {};

  const server = http.createServer(async (req, res) => {
    const auth = req.headers.authorization;
    const expected = `Bearer ${token}`;
    if (auth !== expected) {
      unauthorized(res);
      return;
    }

    const url = new URL(req.url ?? "/", `http://${host}`);
    const reqStart = Date.now();
    const method = req.method ?? "GET";
    try {
      await route(
        options.db,
        req,
        res,
        url,
        startedAt,
        version,
        commit,
        build_date,
        watcherEnabled,
        bgIndexer,
        dataRevision,
        quotaState,
      );
    } catch (e) {
      if (e instanceof HttpReplyError) {
        sendJson(res, e.status, {
          ok: false,
          error: { code: e.code, message: e.message },
        });
        return;
      }
      sendJson(res, 500, {
        ok: false,
        error: {
          code: "internal",
          message: e instanceof Error ? e.message : String(e),
        },
      });
    } finally {
      const ms = Date.now() - reqStart;
      if (process.env.SESSION_HUB_DEBUG === "1" || ms > 500) {
        process.stderr.write(`[daemon] ${method} ${url.pathname} ${ms}ms\n`);
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, host, () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind daemon");
  }
  const port = addr.port;

  if (options.watch) {
    watcherEnabled = true;
    bgIndexer.start();
  }

  const readyInfo: DaemonReadyInfo = { host, port, token, pid: process.pid };
  options.onReady?.(readyInfo);
  writeDaemonEndpoint(readyInfo);

  const close = async (): Promise<void> => {
    await bgIndexer.stop();
    clearDaemonEndpointIfPid(process.pid);
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  };

  return { server, token, port, close };
}

async function route(
  db: SessionHubDatabase,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  startedAt: number,
  version: string,
  commit: string | undefined,
  build_date: string | undefined,
  watcherEnabled: boolean,
  bgIndexer: BackgroundIndexer,
  dataRevision: ReturnType<typeof createDataRevisionTracker>,
  quotaState: {
    quotaRefreshInFlight?:
      | Promise<{ results: unknown; quota_snapshots: unknown }>
      | undefined;
  },
): Promise<void> {
  const method = req.method ?? "GET";
  const path = url.pathname;

  if (method === "GET" && path === DAEMON_ROUTES.health.path) {
    sendJson(res, 200, {
      ok: true,
      data: {
        status: "ok",
        version,
        pid: process.pid,
        uptime_seconds: Math.floor((Date.now() - startedAt) / 1000),
        data_revision: dataRevision.value,
        ...(commit ? { commit } : {}),
        ...(build_date ? { build_date } : {}),
      },
    });
    return;
  }

  if (method === "GET" && path === DAEMON_ROUTES.indexStatus.path) {
    const counts = db.getIndexStatusCounts();
    sendJson(res, 200, {
      ok: true,
      data: {
        db_path: resolveDbPath(),
        schema_version: String(SCHEMA_VERSION),
        parser_version: counts.parserVersion,
        session_count: counts.sessionCount,
        message_count: counts.messageCount,
        skipped_file_count: counts.skippedFileCount,
        index_freshness: toWireFreshness(db.getIndexFreshness()),
        watcher_enabled: watcherEnabled,
        bg_indexer: bgIndexer.getStatus(),
        data_revision: dataRevision.value,
      },
    });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.resolveSession.path) {
    const body = (await readJsonBody(req)) as {
      identifier: string;
      tool?: string;
    };
    const data = db.resolveSessionId(body.identifier, body.tool as ProviderId);
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "GET" && path === DAEMON_ROUTES.listRecent.path) {
    const parsed = ListSessionsQuerySchema.safeParse({
      cwd: url.searchParams.get("cwd") ?? undefined,
      tool: url.searchParams.get("tool") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
      offset: url.searchParams.get("offset") ?? undefined,
      include_hidden: url.searchParams.get("include_hidden") ?? undefined,
    });
    if (!parsed.success) {
      badRequest(parsed.error.message);
    }
    const data = listSessions(db, {
      cwd: parsed.data.cwd,
      tool: parsed.data.tool,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      includeHidden: parsed.data.include_hidden,
    });
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.search.path) {
    const body = await readJsonBody(req);
    const parsed = SearchSessionsRequestSchema.safeParse(body);
    if (!parsed.success) {
      badRequest(parsed.error.message);
    }
    const data = searchSessions(db, {
      query: parsed.data.query,
      mode: parsed.data.mode,
      cursor: parsed.data.cursor,
      tool: parsed.data.tool,
      cwd: parsed.data.cwd,
      timeframe: parsed.data.timeframe,
      limit: parsed.data.limit,
    });
    sendJson(res, 200, { ok: true, data });
    return;
  }

  const sessionMatch = /^\/sessions\/([^/]+)$/.exec(path);
  if (method === "GET" && sessionMatch) {
    const sessionId = decodeURIComponent(sessionMatch[1]!) as SessionId;
    if (!db.getSessionById(sessionId)) {
      notFound(`Session not found: ${sessionId}`);
    }
    const data = getSessionPage(db, sessionId, {
      turn: url.searchParams.get("turn")
        ? Number.parseInt(url.searchParams.get("turn")!, 10)
        : undefined,
      cursor: url.searchParams.get("cursor") ?? undefined,
      max_chars: Number.parseInt(url.searchParams.get("max_chars") ?? "8000", 10),
      turn_limit: Number.parseInt(url.searchParams.get("turn_limit") ?? "10", 10),
      max_tool_chars: Number.parseInt(
        url.searchParams.get("max_tool_chars") ?? "800",
        10,
      ),
    });
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.getContext.path) {
    const body = (await readJsonBody(req)) as Record<string, unknown>;
    const resolved = resolveTargetSession(db, body as never);
    const sessionId = requireSessionId(resolved);
    const data = buildContext(db, sessionId, body as never);
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.getChanges.path) {
    const body = (await readJsonBody(req)) as Record<string, unknown>;
    const resolved = resolveTargetSession(db, body as never);
    const sessionId = requireSessionId(resolved);
    const data = await getSessionChanges(db, sessionId, {
      file: body.file as string | undefined,
      format: (body.format as "summary" | "diff") ?? "summary",
      max_chars: (body.max_chars as number | undefined) ?? 8000,
    });
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.fileTimeline.path) {
    const body = (await readJsonBody(req)) as {
      file: string;
      tool?: string;
      cwd?: string;
      limit?: number;
    };
    const data = getFileTimeline(db, body.file, {
      tool: body.tool as never,
      cwd: body.cwd,
      limit: body.limit,
    });
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.grep.path) {
    const body = (await readJsonBody(req)) as {
      pattern: string;
      tool?: string;
      cwd?: string;
      limit?: number;
    };
    const data = await grepSessions(db, {
      pattern: body.pattern,
      tool: body.tool as never,
      cwd: body.cwd,
      limit: body.limit,
    });
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.quotaRefresh.path) {
    const body = (await readJsonBody(req)) as unknown;
    const parsed = QuotaRefreshRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      badRequest(parsed.error.message);
    }
    const cfgInput = parsed.data.config ?? {};
    const config = {
      ...DEFAULT_QUOTA_FETCH_PROVIDERS,
      ...cfgInput,
    };
    const providers = parsed.data.providers as ProviderId[] | undefined;
    if (!quotaState.quotaRefreshInFlight) {
      quotaState.quotaRefreshInFlight = (async () => {
        const results = await refreshProviderQuotas({
          config,
          ...(providers ? { providers: providers as never } : {}),
        });
        recordQuotaRefreshResults(db, results);
        return {
          results,
          quota_snapshots: listQuotaSnapshotsForUsage(db),
        };
      })().finally(() => {
        quotaState.quotaRefreshInFlight = undefined;
      });
    }
    const data = await quotaState.quotaRefreshInFlight;
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "GET" && path === DAEMON_ROUTES.usage.path) {
    const parsedUsage = UsageQuerySchema.safeParse({
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      cwd: url.searchParams.get("cwd") ?? undefined,
      group_by: url.searchParams.get("group_by") ?? undefined,
    });
    if (!parsedUsage.success) {
      badRequest(parsedUsage.error.message);
    }
    const { from, to, cwd, group_by: groupBy } = parsedUsage.data;
    const providerBuckets = db.getUsageStats(from).map((r) => ({
      key: r.provider,
      input_tokens: r.inputTokens,
      output_tokens: r.outputTokens,
      cache_read_tokens: r.cacheReadTokens,
      cache_creation_tokens: r.cacheCreationTokens,
      estimated_cost_usd: r.totalCost,
      session_count: r.sessionCount,
    }));
    const modelBuckets = db.getModelUsageStats(from).map((r) => ({
      key: r.model,
      input_tokens: r.inputTokens,
      output_tokens: r.outputTokens,
      cache_read_tokens: r.cacheReadTokens,
      cache_creation_tokens: r.cacheCreationTokens,
      estimated_cost_usd: r.totalCost,
      session_count: r.sessionCount,
    }));
    const dailyBuckets = db.getDailyActivityBuckets({ from, to, cwd }).map((r) => ({
      key: r.day,
      input_tokens: r.input_tokens,
      output_tokens: r.output_tokens,
      cache_read_tokens: r.cache_read_tokens,
      cache_creation_tokens: r.cache_creation_tokens,
      estimated_cost_usd: r.estimated_cost_usd,
      session_count: r.session_count,
    }));
    type UsageBucketWire = (typeof providerBuckets)[number];
    let buckets: UsageBucketWire[] = providerBuckets;
    if (groupBy === "model") {
      buckets = modelBuckets as UsageBucketWire[];
    } else if (groupBy === "day") {
      buckets = dailyBuckets as UsageBucketWire[];
    }
    const quota_snapshots = listQuotaSnapshotsForUsage(db);
    const data = {
      buckets,
      provider_buckets: providerBuckets,
      model_buckets: modelBuckets,
      daily_buckets: dailyBuckets,
      quota_snapshots,
    };
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.meta.path) {
    const body = (await readJsonBody(req)) as {
      session_id: SessionId;
      action: string;
      custom_title?: string;
    };
    const data = applyMetaAction(db, body);
    dataRevision.bump();
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.archive.path) {
    const body = (await readJsonBody(req)) as {
      action: string;
      session_id?: SessionId;
    };
    if (body.action === "list") {
      const rows = db
        .getRawDb()
        .prepare("SELECT * FROM archives ORDER BY archived_at DESC LIMIT 200")
        .all() as Array<{
        session_id: string;
        archive_path: string;
        archived_at: string;
        file_size: number;
        sha256: string;
      }>;
      sendJson(res, 200, {
        ok: true,
        data: {
          archives: rows.map((r) => ({
            session_id: r.session_id,
            archive_path: r.archive_path,
            archived_at: r.archived_at,
            file_size: r.file_size,
            sha256: r.sha256,
          })),
        },
      });
      return;
    }
    if (body.action === "archive" && body.session_id) {
      const session = db.getSessionById(body.session_id);
      if (!session) {
        notFound(`Session not found: ${body.session_id}`);
      }
      const record = archiveSessionJsonl(
        body.session_id,
        resolveSessionJsonlArchivePath(session),
        nodePath.join(resolveDataDir(), "archives"),
      );
      db.recordArchive(record);
      dataRevision.bump();
      sendJson(res, 200, {
        ok: true,
        data: { archive_path: record.archivePath },
      });
      return;
    }
    throw new Error("archive requires action archive|list");
  }

  if (method === "POST" && path === DAEMON_ROUTES.export.path) {
    const body = (await readJsonBody(req)) as {
      session_ids: SessionId[];
      out_dir?: string;
    };
    const files: string[] = [];
    const outDir = body.out_dir ?? nodePath.join(resolveDataDir(), "exports");
    fs.mkdirSync(outDir, { recursive: true });
    for (const id of body.session_ids) {
      const session = db.getSessionById(id);
      if (!session) {
        continue;
      }
      const messages = db.getSessionMessages(id).map((m) => m.message);
      const md = exportSessionMarkdown(session, messages);
      const dest = nodePath.join(outDir, `${id.replace(":", "_")}.md`);
      fs.writeFileSync(dest, md, "utf8");
      files.push(dest);
    }
    sendJson(res, 200, { ok: true, data: { files } });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.import.path) {
    const body = (await readJsonBody(req)) as { path: string };
    const raw = fs.readFileSync(body.path, "utf8");
    const imported = importSessionMarkdown(raw);
    sendJson(res, 200, {
      ok: true,
      data: {
        session_id: imported.sessionId ?? "cursor:imported",
        imported_path: body.path,
      },
    });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.fork.path) {
    const body = (await readJsonBody(req)) as {
      session_id: SessionId;
      from_turn: number;
    };
    const session = db.getSessionById(body.session_id);
    if (!session) {
      notFound(`Session not found: ${body.session_id}`);
    }
    const messages = db.getSessionMessages(body.session_id).map((m) => m.message);
    const forked = forkSessionFromTurn(session, messages, body.from_turn);
    const dest = nodePath.join(
      resolveDataDir(),
      "forks",
      `${forked.session.sessionId.replace(":", "_")}.jsonl`,
    );
    fs.mkdirSync(nodePath.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, `${forked.jsonlLines.join("\n")}\n`, "utf8");
    sendJson(res, 200, {
      ok: true,
      data: { new_session_id: forked.session.sessionId, output_path: dest },
    });
    return;
  }

  if (method === "GET" && path === "/apply/history") {
    const sessionId = url.searchParams.get("session_id") as SessionId | null;
    if (!sessionId) {
      sendJson(res, 400, {
        ok: false,
        error: { code: "bad_request", message: "session_id required" },
      });
      return;
    }
    const limit = Number.parseInt(url.searchParams.get("limit") ?? "50", 10);
    sendJson(res, 200, {
      ok: true,
      data: { records: db.getApplyHistory(sessionId, limit) },
    });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.convert.path) {
    const body = (await readJsonBody(req)) as Parameters<
      typeof executeConvert
    >[1];
    const data = executeConvert(db, body);
    sendJson(res, 200, { ok: true, data });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.apply.path) {
    const body = (await readJsonBody(req)) as Parameters<
      typeof executeApplyChange
    >[1];
    const outcome = await executeApplyChange(db, body);
    if (!outcome.ok) {
      sendJson(res, outcome.status, { ok: false, ...outcome.data });
      return;
    }
    sendJson(res, 200, { ok: true, data: outcome.data });
    return;
  }

  if (method === "POST" && path === DAEMON_ROUTES.reindex.path) {
    const body = (await readJsonBody(req)) as { full?: boolean };
    await bgIndexer.preemptForManual();
    try {
      const summary = await runIncrementalScan(db, body.full ? { full: true } : undefined);
      dataRevision.bump();
      sendJson(res, 200, {
        ok: true,
        data: {
          indexed_files: summary.indexed,
          skipped_files: summary.skipped,
          duration_ms: summary.durationMs,
        },
      });
    } finally {
      bgIndexer.resumeAfterManual();
    }
    return;
  }

  sendJson(res, 404, {
    ok: false,
    error: { code: "not_found", message: `${method} ${path}` },
  });
}

function applyMetaAction(
  db: SessionHubDatabase,
  body: {
    session_id: SessionId;
    action: string;
    custom_title?: string;
  },
): Record<string, unknown> {
  const id = body.session_id;
  switch (body.action) {
    case "pin":
      db.updateSessionMeta(id, { pinned: true });
      return { session_id: id, pinned: true };
    case "unpin":
      db.updateSessionMeta(id, { pinned: false });
      return { session_id: id, pinned: false };
    case "hide":
      db.updateSessionMeta(id, { hidden: true });
      return { session_id: id, hidden: true };
    case "unhide":
      db.updateSessionMeta(id, { hidden: false });
      return { session_id: id, hidden: false };
    case "rename":
      db.updateSessionMeta(id, { customTitle: body.custom_title ?? null });
      return { session_id: id, custom_title: body.custom_title ?? null };
    case "delete":
      db.deleteSession(id);
      return { session_id: id, deleted: true };
    default:
      throw new Error(`Unknown meta action: ${body.action}`);
  }
}