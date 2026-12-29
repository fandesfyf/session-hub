import fs from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";
import type {
  ApplyAction,
  ApplyHistoryRecord,
  ArchiveRecord,
  FileChangeRecord,
  IndexFreshness,
  NormalizedMessage,
  NormalizedSession,
  ProviderId,
  QuotaSnapshot,
  SessionAnchor,
  SessionId,
  SessionIdResolution,
} from "../types.js";
import { escapeFts5Match, likePatternContains } from "./fts.js";
import { normalizeFileMtimeMs } from "./mtime.js";
import { resolveDbPath } from "./paths.js";
import { migrate } from "./schema.js";
import {
  quotaResetsAtFromRawJson,
  quotaUsedPctFromRawJson,
} from "../services/quota-from-raw.js";
import {
  modelFilterLikePattern,
  parseInclusiveIsoBound,
  sqlSessionHasErrorFilter,
} from "../services/session-query-filters.js";

export interface IndexedMessage {
  turnIndex: number;
  message: NormalizedMessage;
}

export interface SearchQuickParams {
  query: string;
  cwd?: string | undefined;
  tool?: ProviderId | undefined;
  timeframe?: string | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
  model?: string | undefined;
  tool_name?: string | undefined;
  since?: string | undefined;
  until?: string | undefined;
  has_error?: boolean | undefined;
}

export interface SearchQuickResult {
  sessions: SessionAnchor[];
  nextCursor?: string | undefined;
}

export interface ListRecentParams {
  cwd?: string | undefined;
  tool?: ProviderId | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
  includeHidden?: boolean | undefined;
}

export interface SessionMetaUpdate {
  pinned?: boolean | undefined;
  customTitle?: string | null | undefined;
  hidden?: boolean | undefined;
  archived?: boolean | undefined;
}

export interface MetadataSnapshotV1 {
  version: 1;
  exportedAt: string;
  sessions: Record<
    string,
    {
      pinned?: boolean;
      customTitle?: string;
      hidden?: boolean;
    }
  >;
}

export interface UsageStatsRow {
  provider: ProviderId;
  sessionCount: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  totalCost: number;
}

export interface ModelUsageStatsRow {
  model: string;
  sessionCount: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  totalCost: number;
}

export interface FileSessionHit {
  sessionId: SessionId;
  provider: ProviderId;
  title: string;
  turnIndex: number;
  operation: FileChangeRecord["operation"];
  timestamp?: string | undefined;
  lastModified: string;
}

const SESSION_ID_RE =
  /^(cursor|codex|claude|antigravity|grok|opencode|zcode|dsh|copilot):(.+)$/;

export interface SessionHubDatabaseOptions {
  dbPath?: string | undefined;
  /** Open in-memory when true (tests). */
  memory?: boolean | undefined;
}

export interface IndexStatusCounts {
  sessionCount: number;
  messageCount: number;
  skippedFileCount: number;
  parserVersion: string;
}

export class SessionHubDatabase {
  private readonly db: Database.Database;
  private inFlightRefresh: Promise<void> | null = null;
  private lastRefreshCompletedAt = 0;
  private indexStatusCache: { at: number; data: IndexStatusCounts } | undefined;

  constructor(options: SessionHubDatabaseOptions = {}) {
    const dbPath = options.memory ? ":memory:" : resolveDbPath(options.dbPath);
    if (!options.memory) {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("synchronous = NORMAL");
    this.db.pragma("foreign_keys = ON");
    this.db.pragma("busy_timeout = 5000");
    migrate(this.db);
  }

  close(): void {
    this.db.close();
  }

  getRawDb(): Database.Database {
    return this.db;
  }

  getMeta(key: string): string | undefined {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as
      | { value: string }
      | undefined;
    return row?.value;
  }

  setMeta(key: string, value: string): void {
    this.db
      .prepare(
        "INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(key, value);
  }

  shouldSkipKnownBad(filePath: string, mtimeMs: number, parserVersion: string): boolean {
    const row = this.db
      .prepare(
        "SELECT mtime_ms, parser_version FROM index_skips WHERE file_path = ?",
      )
      .get(filePath) as { mtime_ms: number; parser_version: string } | undefined;
    if (!row) {
      return false;
    }
    return row.mtime_ms === mtimeMs && row.parser_version === parserVersion;
  }

  recordSkip(filePath: string, mtimeMs: number, reason: string, parserVersion: string): void {
    this.db
      .prepare(
        `INSERT INTO index_skips(file_path, mtime_ms, reason, parser_version)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(file_path) DO UPDATE SET
           mtime_ms = excluded.mtime_ms,
           reason = excluded.reason,
           parser_version = excluded.parser_version`,
      )
      .run(filePath, mtimeMs, reason, parserVersion);
  }

  shouldReindex(
    filePath: string,
    mtimeMs: number,
    fileSize: number,
    parserVersion: string,
  ): boolean {
    mtimeMs = normalizeFileMtimeMs(mtimeMs);
    if (this.shouldSkipKnownBad(filePath, mtimeMs, parserVersion)) {
      return false;
    }
    const row = this.db
      .prepare(
        "SELECT file_mtime_ms, file_size, parser_version FROM sessions WHERE file_path = ?",
      )
      .get(filePath) as
      | { file_mtime_ms: number; file_size: number; parser_version: string }
      | undefined;
    if (!row) {
      return true;
    }
    return (
      normalizeFileMtimeMs(row.file_mtime_ms) !== mtimeMs ||
      row.file_size !== fileSize ||
      row.parser_version !== parserVersion
    );
  }

  upsertSessionBundle(
    session: NormalizedSession,
    messages: IndexedMessage[],
    fileChanges: FileChangeRecord[],
  ): void {
    const displayTitle = session.customTitle ?? session.title;
    const projectPath = session.projectPath ?? session.cwd ?? "";

    const tx = this.db.transaction(() => {
      const existingIds = this.db
        .prepare("SELECT id FROM messages WHERE session_id = ?")
        .all(session.sessionId) as { id: number }[];
      for (const { id } of existingIds) {
        this.db.prepare("DELETE FROM messages_fts WHERE rowid = ?").run(id);
      }
      this.db.prepare("DELETE FROM messages WHERE session_id = ?").run(session.sessionId);
      this.db.prepare("DELETE FROM file_changes WHERE session_id = ?").run(session.sessionId);

      this.db
        .prepare(
          `INSERT INTO sessions (
            session_id, provider, raw_id, project_path, canonical_project_path, cwd,
            title, custom_title, start_time, end_time, last_modified, file_path,
            file_size, file_mtime_ms, parser_version, source_missing, git_branches,
            models_used, user_messages, ai_messages, input_tokens, output_tokens,
            cache_read_tokens, cache_creation_tokens, total_cost, files_changed,
            total_additions, total_deletions, pinned, hidden, archived, source_file_path
          ) VALUES (
            @sessionId, @provider, @rawId, @projectPath, @canonicalProjectPath, @cwd,
            @title, @customTitle, @startTime, @endTime, @lastModified, @filePath,
            @fileSize, @fileMtimeMs, @parserVersion, 0, @gitBranches,
            @modelsUsed, @userMessages, @aiMessages, @inputTokens, @outputTokens,
            @cacheReadTokens, @cacheCreationTokens, @totalCost, @filesChanged,
            @totalAdditions, @totalDeletions, @pinned, @hidden, @archived,
            @sourceFilePath
          )
          ON CONFLICT(session_id) DO UPDATE SET
            provider = excluded.provider,
            raw_id = excluded.raw_id,
            project_path = excluded.project_path,
            canonical_project_path = excluded.canonical_project_path,
            cwd = excluded.cwd,
            title = excluded.title,
            custom_title = sessions.custom_title,
            start_time = excluded.start_time,
            end_time = excluded.end_time,
            last_modified = excluded.last_modified,
            file_path = excluded.file_path,
            file_size = excluded.file_size,
            file_mtime_ms = excluded.file_mtime_ms,
            parser_version = excluded.parser_version,
            source_missing = 0,
            git_branches = excluded.git_branches,
            models_used = excluded.models_used,
            user_messages = excluded.user_messages,
            ai_messages = excluded.ai_messages,
            input_tokens = excluded.input_tokens,
            output_tokens = excluded.output_tokens,
            cache_read_tokens = excluded.cache_read_tokens,
            cache_creation_tokens = excluded.cache_creation_tokens,
            total_cost = excluded.total_cost,
            files_changed = excluded.files_changed,
            total_additions = excluded.total_additions,
            total_deletions = excluded.total_deletions,
            pinned = sessions.pinned,
            hidden = sessions.hidden,
            archived = sessions.archived,
            source_file_path = COALESCE(sessions.source_file_path, excluded.source_file_path)`,
        )
        .run({
          sessionId: session.sessionId,
          provider: session.provider,
          rawId: session.rawId,
          projectPath: session.projectPath ?? null,
          canonicalProjectPath: session.canonicalProjectPath ?? null,
          cwd: session.cwd ?? null,
          title: session.title,
          customTitle: session.customTitle ?? null,
          startTime: session.startTime ?? null,
          endTime: session.endTime ?? null,
          lastModified: session.lastModified,
          filePath: session.filePath,
          fileSize: session.fileSize,
          fileMtimeMs: normalizeFileMtimeMs(session.fileMtimeMs),
          parserVersion: session.parserVersion,
          gitBranches: session.gitBranches ? JSON.stringify(session.gitBranches) : null,
          modelsUsed: session.modelsUsed ? JSON.stringify(session.modelsUsed) : null,
          userMessages: session.userMessages,
          aiMessages: session.aiMessages,
          inputTokens: session.inputTokens,
          outputTokens: session.outputTokens,
          cacheReadTokens: session.cacheReadTokens,
          cacheCreationTokens: session.cacheCreationTokens,
          totalCost: session.totalCost ?? null,
          filesChanged: session.filesChanged,
          totalAdditions: session.totalAdditions,
          totalDeletions: session.totalDeletions,
          pinned: session.pinned ? 1 : 0,
          hidden: session.hidden ? 1 : 0,
          archived: session.archived ? 1 : 0,
          sourceFilePath: session.sourceFilePath ?? null,
        });

      const insertMsg = this.db.prepare(
        `INSERT INTO messages (
          session_id, turn_index, seq, role, timestamp, text, model, tokens_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const insertFts = this.db.prepare(
        `INSERT INTO messages_fts(rowid, text, session_title, project_path)
         VALUES (?, ?, ?, ?)`,
      );

      for (const { turnIndex, message } of messages) {
        const info = insertMsg.run(
          session.sessionId,
          turnIndex,
          message.seq,
          message.role,
          message.timestamp ?? null,
          message.text,
          message.model ?? null,
          message.tokensJson ?? null,
        );
        const rowid = Number(info.lastInsertRowid);
        insertFts.run(rowid, message.text, displayTitle, projectPath);
      }

      const insertFc = this.db.prepare(
        `INSERT INTO file_changes (
          session_id, turn_index, file_path, operation, additions, deletions, timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const fc of fileChanges) {
        insertFc.run(
          session.sessionId,
          fc.turnIndex,
          fc.filePath,
          fc.operation,
          fc.additions,
          fc.deletions,
          fc.timestamp ?? null,
        );
      }
    });
    tx();
    this.bumpIndexStatusCountsCache();
  }

  markMissingSources(existingFilePaths: Iterable<string>): void {
    const paths = [...existingFilePaths];
    const tx = this.db.transaction(() => {
      this.db.prepare("UPDATE sessions SET source_missing = 0 WHERE file_path IN (SELECT value FROM json_each(?))").run(
        JSON.stringify(paths),
      );
      this.db.prepare(
        `UPDATE sessions SET source_missing = 1
         WHERE file_path NOT IN (SELECT value FROM json_each(?))
           AND parser_version != 'import'`,
      ).run(JSON.stringify(paths));
    });
    tx();
  }

  async refreshIfStale(
    scanFn: () => void | Promise<void>,
    cooldownMs = 2000,
  ): Promise<void> {
    if (this.inFlightRefresh) {
      return this.inFlightRefresh;
    }
    const now = Date.now();
    if (now - this.lastRefreshCompletedAt < cooldownMs) {
      return;
    }
    this.inFlightRefresh = Promise.resolve(scanFn())
      .then(() => {
        this.lastRefreshCompletedAt = Date.now();
        this.setMeta("last_scan_at", new Date().toISOString());
      })
      .finally(() => {
        this.inFlightRefresh = null;
      });
    return this.inFlightRefresh;
  }

  searchQuick(params: SearchQuickParams): SearchQuickResult {
    const query = params.query.trim();
    const limit = params.limit ?? 10;
    const offset = decodeOffsetCursor(params.cursor);
    const sinceIso = params.timeframe ? parseTimeframeSince(params.timeframe) : undefined;

    if (query.length >= 3) {
      return this.searchQuickFts(query, params, limit, offset, sinceIso);
    }
    return this.searchQuickSessionsOnly(query, params, limit, offset, sinceIso);
  }

  resolveSessionId(input: string, toolHint?: ProviderId): SessionIdResolution {
    const trimmed = input.trim();
    if (trimmed.length === 0) {
      return { error: "Empty session identifier" };
    }

    const namespaced = SESSION_ID_RE.exec(trimmed);
    if (namespaced) {
      const sessionId = trimmed as SessionId;
      const found = this.getSessionRowById(sessionId);
      if (found) {
        return { sessionId };
      }
      return { error: `No session found for ${sessionId}` };
    }

    if (toolHint) {
      const sessionId = `${toolHint}:${trimmed}` as SessionId;
      const found = this.getSessionRowById(sessionId);
      if (found) {
        return { sessionId };
      }
      return { error: `No session found for ${sessionId}` };
    }

    const bareMatches = this.db
      .prepare(
        `SELECT session_id FROM sessions WHERE raw_id = ? AND hidden = 0 ORDER BY last_modified DESC`,
      )
      .all(trimmed) as { session_id: string }[];
    if (bareMatches.length === 1) {
      const only = bareMatches[0]!;
      return { sessionId: only.session_id as SessionId };
    }
    if (bareMatches.length > 1) {
      return {
        candidates: bareMatches.map((r) => this.rowToAnchor(this.getSessionRowById(r.session_id as SessionId)!)),
        error: "Ambiguous bare id across providers; pass tool hint or use provider:raw_id",
      };
    }

    const titleMatches = this.db
      .prepare(
        `SELECT session_id FROM sessions
         WHERE hidden = 0 AND (
           LOWER(title) = LOWER(?) OR LOWER(COALESCE(custom_title, '')) = LOWER(?)
         )
         ORDER BY last_modified DESC`,
      )
      .all(trimmed, trimmed) as { session_id: string }[];

    if (titleMatches.length === 1) {
      const only = titleMatches[0]!;
      return { sessionId: only.session_id as SessionId };
    }
    if (titleMatches.length > 1) {
      return {
        candidates: titleMatches.map((r) =>
          this.rowToAnchor(this.getSessionRowById(r.session_id as SessionId)!),
        ),
        error: "Ambiguous session title; use session_id or narrow with tool",
      };
    }

    return { error: `No session matches "${trimmed}"` };
  }

  listRecentSessions(params: ListRecentParams = {}): SessionAnchor[] {
    const limit = params.limit ?? 20;
    const offset = params.offset ?? 0;
    const clauses: string[] = ["hidden = 0"];
    const bind: unknown[] = [];
    if (params.tool) {
      clauses.push("provider = ?");
      bind.push(params.tool);
    }
    if (params.cwd) {
      clauses.push("(cwd LIKE ? OR project_path LIKE ? OR canonical_project_path LIKE ?)");
      const pat = likePatternContains(params.cwd);
      bind.push(pat, pat, pat);
    }
    const sql = `
      SELECT * FROM sessions
      WHERE ${clauses.join(" AND ")}
      ORDER BY pinned DESC, last_modified DESC
      LIMIT ? OFFSET ?
    `;
    bind.push(limit, offset);
    const rows = this.db.prepare(sql).all(...bind) as SessionRow[];
    return rows.map((r) => this.rowToAnchor(r));
  }

  countSessions(params: {
    tool?: ProviderId | undefined;
    cwd?: string | undefined;
    includeHidden?: boolean | undefined;
  } = {}): number {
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
      clauses.push(
        "(cwd LIKE ? OR project_path LIKE ? OR canonical_project_path LIKE ?)",
      );
      const pat = likePatternContains(params.cwd);
      bind.push(pat, pat, pat);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const row = this.db
      .prepare(`SELECT COUNT(*) AS n FROM sessions ${where}`)
      .get(...bind) as { n: number };
    return row.n;
  }

  getDailyActivityBuckets(params: {
    from?: string | undefined;
    to?: string | undefined;
    cwd?: string | undefined;
  } = {}): Array<{
    day: string;
    session_count: number;
    input_tokens: number;
    output_tokens: number;
    cache_read_tokens: number;
    cache_creation_tokens: number;
    estimated_cost_usd: number;
  }> {
    const clauses = ["hidden = 0"];
    const bind: unknown[] = [];
    if (params.from) {
      clauses.push("last_modified >= ?");
      bind.push(params.from);
    }
    if (params.to) {
      clauses.push("last_modified < ?");
      bind.push(params.to);
    }
    if (params.cwd) {
      clauses.push(
        "(cwd LIKE ? OR project_path LIKE ? OR canonical_project_path LIKE ?)",
      );
      const pat = likePatternContains(params.cwd);
      bind.push(pat, pat, pat);
    }
    const rows = this.db
      .prepare(
        `SELECT date(last_modified) AS day,
                COUNT(*) AS session_count,
                COALESCE(SUM(input_tokens), 0) AS input_tokens,
                COALESCE(SUM(output_tokens), 0) AS output_tokens,
                COALESCE(SUM(cache_read_tokens), 0) AS cache_read_tokens,
                COALESCE(SUM(cache_creation_tokens), 0) AS cache_creation_tokens,
                COALESCE(SUM(total_cost), 0) AS estimated_cost_usd
         FROM sessions
         WHERE ${clauses.join(" AND ")}
         GROUP BY day
         ORDER BY day ASC`,
      )
      .all(...bind) as Array<{
      day: string;
      session_count: number;
      input_tokens: number;
      output_tokens: number;
      cache_read_tokens: number;
      cache_creation_tokens: number;
      estimated_cost_usd: number;
    }>;
    return rows;
  }

  getSessionById(sessionId: SessionId): NormalizedSession | undefined {
    const row = this.getSessionRowById(sessionId);
    return row ? this.rowToSession(row) : undefined;
  }

  getSessionMessages(sessionId: SessionId): Array<IndexedMessage & { id: number }> {
    const rows = this.db
      .prepare(
        `SELECT id, turn_index, seq, role, timestamp, text, model, tokens_json
         FROM messages WHERE session_id = ?
         ORDER BY turn_index ASC, seq ASC`,
      )
      .all(sessionId) as MessageRow[];
    return rows.map((r) => ({
      id: r.id,
      turnIndex: r.turn_index,
      message: {
        seq: r.seq,
        role: r.role as NormalizedMessage["role"],
        timestamp: r.timestamp ?? undefined,
        text: r.text,
        model: r.model ?? undefined,
        tokensJson: r.tokens_json ?? undefined,
      },
    }));
  }

  updateSessionMeta(sessionId: SessionId, update: SessionMetaUpdate): boolean {
    const sets: string[] = [];
    const bind: unknown[] = [];
    if (update.pinned !== undefined) {
      sets.push("pinned = ?");
      bind.push(update.pinned ? 1 : 0);
    }
    if (update.hidden !== undefined) {
      sets.push("hidden = ?");
      bind.push(update.hidden ? 1 : 0);
    }
    if (update.archived !== undefined) {
      sets.push("archived = ?");
      bind.push(update.archived ? 1 : 0);
    }
    if (update.customTitle !== undefined) {
      sets.push("custom_title = ?");
      bind.push(update.customTitle);
      if (update.customTitle !== null) {
        this.syncFtsSessionTitle(sessionId, update.customTitle);
      } else {
        const row = this.getSessionRowById(sessionId);
        if (row) {
          this.syncFtsSessionTitle(sessionId, row.title);
        }
      }
    }
    if (sets.length === 0) {
      return false;
    }
    bind.push(sessionId);
    const info = this.db
      .prepare(`UPDATE sessions SET ${sets.join(", ")} WHERE session_id = ?`)
      .run(...bind);
    return info.changes > 0;
  }

  isSessionDeleted(sessionId: SessionId): boolean {
    const row = this.db
      .prepare("SELECT 1 FROM deleted_sessions WHERE session_id = ? LIMIT 1")
      .get(sessionId);
    return row !== undefined;
  }

  isFilePathTombstoned(filePath: string): boolean {
    const row = this.db
      .prepare("SELECT 1 FROM deleted_sessions WHERE file_path = ? LIMIT 1")
      .get(filePath);
    return row !== undefined;
  }

  deleteSession(sessionId: SessionId): boolean {
    const existing = this.getSessionRowById(sessionId);
    const ids = this.db
      .prepare("SELECT id FROM messages WHERE session_id = ?")
      .all(sessionId) as { id: number }[];
    const tx = this.db.transaction(() => {
      if (existing) {
        this.db
          .prepare(
            `INSERT INTO deleted_sessions(session_id, file_path, deleted_at)
             VALUES (?, ?, ?)
             ON CONFLICT(session_id) DO UPDATE SET
               file_path = excluded.file_path,
               deleted_at = excluded.deleted_at`,
          )
          .run(sessionId, existing.file_path, new Date().toISOString());
      }
      for (const { id } of ids) {
        this.db.prepare("DELETE FROM messages_fts WHERE rowid = ?").run(id);
      }
      this.db.prepare("DELETE FROM file_changes WHERE session_id = ?").run(sessionId);
      this.db.prepare("DELETE FROM messages WHERE session_id = ?").run(sessionId);
      const info = this.db.prepare("DELETE FROM sessions WHERE session_id = ?").run(sessionId);
      return info.changes > 0;
    });
    const deleted = tx();
    if (deleted) {
      this.bumpIndexStatusCountsCache();
    }
    return deleted;
  }

  recordArchive(record: ArchiveRecord): void {
    this.db
      .prepare(
        `INSERT INTO archives(session_id, archive_path, archived_at, file_size, sha256)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(session_id) DO UPDATE SET
           archive_path = excluded.archive_path,
           archived_at = excluded.archived_at,
           file_size = excluded.file_size,
           sha256 = excluded.sha256`,
      )
      .run(record.sessionId, record.archivePath, record.archivedAt, record.fileSize, record.sha256);
    this.db.prepare("UPDATE sessions SET archived = 1 WHERE session_id = ?").run(record.sessionId);
  }

  getArchive(sessionId: SessionId): ArchiveRecord | undefined {
    const row = this.db
      .prepare("SELECT * FROM archives WHERE session_id = ?")
      .get(sessionId) as ArchiveRow | undefined;
    if (!row) {
      return undefined;
    }
    return {
      sessionId: row.session_id as SessionId,
      archivePath: row.archive_path,
      archivedAt: row.archived_at,
      fileSize: row.file_size,
      sha256: row.sha256,
    };
  }

  recordQuotaSnapshot(snapshot: QuotaSnapshot): number {
    const info = this.db
      .prepare(
        `INSERT INTO quota_snapshots(
          provider, recorded_at, window_label, used_pct, resets_at, raw_json
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        snapshot.provider,
        snapshot.recordedAt,
        snapshot.windowLabel ?? null,
        snapshot.usedPct ?? null,
        snapshot.resetsAt ?? null,
        snapshot.rawJson,
      );
    return Number(info.lastInsertRowid);
  }

  private quotaRowToSnapshot(row: QuotaRow): QuotaSnapshot {
    let usedPct = row.used_pct ?? undefined;
    let resetsAt = row.resets_at ?? undefined;
    if (usedPct == null && row.raw_json) {
      const fromRaw = quotaUsedPctFromRawJson(row.raw_json);
      if (fromRaw !== undefined) {
        usedPct = fromRaw;
      }
    }
    if (!resetsAt && row.raw_json) {
      const fromRaw = quotaResetsAtFromRawJson(row.raw_json, row.recorded_at);
      if (fromRaw) {
        resetsAt = fromRaw;
      }
    }
    return {
      id: row.id,
      provider: row.provider as ProviderId,
      recordedAt: row.recorded_at,
      windowLabel: row.window_label ?? undefined,
      usedPct,
      resetsAt: resetsAt ?? undefined,
      rawJson: row.raw_json,
    };
  }

  getRecentQuotaSnapshots(
    provider: ProviderId,
    limit: number,
  ): QuotaSnapshot[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM quota_snapshots WHERE provider = ?
         ORDER BY recorded_at DESC LIMIT ?`,
      )
      .all(provider, limit) as QuotaRow[];
    return rows.map((row) => this.quotaRowToSnapshot(row));
  }

  getLatestQuota(provider: ProviderId): QuotaSnapshot | undefined {
    const row = this.db
      .prepare(
        `SELECT * FROM quota_snapshots WHERE provider = ?
         ORDER BY recorded_at DESC LIMIT 1`,
      )
      .get(provider) as QuotaRow | undefined;
    if (!row) {
      return undefined;
    }
    return this.quotaRowToSnapshot(row);
  }

  recordApplyHistory(record: ApplyHistoryRecord): number {
    const info = this.db
      .prepare(
        `INSERT INTO apply_history(
          session_id, turn_index, file_path, action,
          before_sha256, after_sha256, backup_path, applied_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.sessionId,
        record.turnIndex,
        record.filePath,
        record.action,
        record.beforeSha256,
        record.afterSha256,
        record.backupPath,
        record.appliedAt,
      );
    return Number(info.lastInsertRowid);
  }

  getApplyHistory(sessionId: SessionId, limit = 50): ApplyHistoryRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM apply_history WHERE session_id = ?
         ORDER BY applied_at DESC LIMIT ?`,
      )
      .all(sessionId, limit) as ApplyRow[];
    return rows.map((r) => ({
      id: r.id,
      sessionId: r.session_id as SessionId,
      turnIndex: r.turn_index,
      filePath: r.file_path,
      action: r.action as ApplyAction,
      beforeSha256: r.before_sha256,
      afterSha256: r.after_sha256,
      backupPath: r.backup_path,
      appliedAt: r.applied_at,
    }));
  }

  getFileSessions(filePathQuery: string, limit = 50): FileSessionHit[] {
    const normalized = normalizePathForLookup(filePathQuery);
    const pat = likePatternContains(normalized);
    const rows = this.db
      .prepare(
        `SELECT fc.session_id, fc.turn_index, fc.operation, fc.timestamp,
                s.provider, s.title, s.custom_title, s.last_modified
         FROM file_changes fc
         JOIN sessions s ON s.session_id = fc.session_id
         WHERE fc.file_path LIKE ? ESCAPE '\\'
         ORDER BY COALESCE(fc.timestamp, s.last_modified) DESC
         LIMIT ?`,
      )
      .all(pat, limit) as FileJoinRow[];
    return rows.map((r) => ({
      sessionId: r.session_id as SessionId,
      provider: r.provider as ProviderId,
      title: r.custom_title ?? r.title,
      turnIndex: r.turn_index,
      operation: r.operation as FileChangeRecord["operation"],
      timestamp: r.timestamp ?? undefined,
      lastModified: r.last_modified,
    }));
  }

  getUsageStats(from?: string): UsageStatsRow[] {
    const clauses = ["hidden = 0"];
    const bind: unknown[] = [];
    if (from) {
      clauses.push("last_modified >= ?");
      bind.push(from);
    }
    const rows = this.db
      .prepare(
        `SELECT provider,
                COUNT(*) as session_count,
                COALESCE(SUM(input_tokens), 0) as input_tokens,
                COALESCE(SUM(output_tokens), 0) as output_tokens,
                COALESCE(SUM(cache_read_tokens), 0) as cache_read_tokens,
                COALESCE(SUM(cache_creation_tokens), 0) as cache_creation_tokens,
                COALESCE(SUM(total_cost), 0) as total_cost
         FROM sessions WHERE ${clauses.join(" AND ")}
         GROUP BY provider`,
      )
      .all(...bind) as UsageRow[];
    return rows.map((r) => ({
      provider: r.provider as ProviderId,
      sessionCount: r.session_count,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      cacheReadTokens: r.cache_read_tokens,
      cacheCreationTokens: r.cache_creation_tokens,
      totalCost: r.total_cost,
    }));
  }

  getModelUsageStats(from?: string): ModelUsageStatsRow[] {
    const clauses = ["hidden = 0"];
    const bind: unknown[] = [];
    if (from) {
      clauses.push("last_modified >= ?");
      bind.push(from);
    }
    const rows = this.db
      .prepare(
        `SELECT
          CASE
            WHEN models_used IS NULL OR models_used = '' OR models_used = '[]'
            THEN 'unknown'
            ELSE COALESCE(json_extract(models_used, '$[0]'), 'unknown')
          END AS model,
          COUNT(*) AS session_count,
          COALESCE(SUM(input_tokens), 0) AS input_tokens,
          COALESCE(SUM(output_tokens), 0) AS output_tokens,
          COALESCE(SUM(cache_read_tokens), 0) AS cache_read_tokens,
          COALESCE(SUM(cache_creation_tokens), 0) AS cache_creation_tokens,
          COALESCE(SUM(total_cost), 0) AS total_cost
        FROM sessions
        WHERE ${clauses.join(" AND ")}
        GROUP BY model
        ORDER BY input_tokens + output_tokens DESC`,
      )
      .all(...bind) as Array<UsageRow & { model: string }>;
    return rows.map((r) => ({
      model: r.model,
      sessionCount: r.session_count,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      cacheReadTokens: r.cache_read_tokens,
      cacheCreationTokens: r.cache_creation_tokens,
      totalCost: r.total_cost,
    }));
  }

  /**
   * Fast counts for daemon `GET /index/status` (no FTS scans).
   * ponytail: 3s TTL smooths status-bar polling under concurrent writers.
   */
  getIndexStatusCounts(ttlMs = 3_000): IndexStatusCounts {
    const now = Date.now();
    if (this.indexStatusCache && now - this.indexStatusCache.at < ttlMs) {
      return this.indexStatusCache.data;
    }
    const row = this.db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM sessions) AS session_count,
          (SELECT COUNT(*) FROM messages) AS message_count,
          (SELECT COUNT(*) FROM index_skips) AS skipped_file_count,
          (SELECT parser_version FROM sessions ORDER BY last_modified DESC LIMIT 1) AS parser_version`,
      )
      .get() as {
      session_count: number;
      message_count: number;
      skipped_file_count: number;
      parser_version: string | null;
    };
    const data: IndexStatusCounts = {
      sessionCount: row.session_count,
      messageCount: row.message_count,
      skippedFileCount: row.skipped_file_count,
      parserVersion: row.parser_version ?? "unknown",
    };
    this.indexStatusCache = { at: now, data };
    return data;
  }

  bumpIndexStatusCountsCache(): void {
    this.indexStatusCache = undefined;
  }

  getIndexFreshness(diskLatestMtimeMs?: number): IndexFreshness {
    const diskFromMeta = this.getMeta("disk_latest_mtime_ms");
    const disk = normalizeFileMtimeMs(
      diskLatestMtimeMs ??
        (diskFromMeta !== undefined ? Number.parseInt(diskFromMeta, 10) : 0),
    );
    const indexedMs = this.getIndexedLatestFileMtimeMs();
    const lastScanAt = this.getMeta("last_scan_at");
    return {
      diskLatestMtimeMs: disk,
      indexedLatestTurnTimeMs: indexedMs,
      possiblyStale: indexedMs === null ? disk > 0 : disk > indexedMs,
      lastScanAt,
    };
  }

  setDiskLatestMtimeMs(ms: number): void {
    this.setMeta("disk_latest_mtime_ms", String(normalizeFileMtimeMs(ms)));
  }

  exportMetadataSnapshot(): MetadataSnapshotV1 {
    const rows = this.db
      .prepare(
        `SELECT session_id, pinned, custom_title, hidden FROM sessions
         WHERE pinned = 1 OR hidden = 1 OR custom_title IS NOT NULL`,
      )
      .all() as Pick<SessionRow, "session_id" | "pinned" | "custom_title" | "hidden">[];
    const sessions: MetadataSnapshotV1["sessions"] = {};
    for (const r of rows) {
      const entry: MetadataSnapshotV1["sessions"][string] = {};
      if (r.pinned) {
        entry.pinned = true;
      }
      if (r.hidden) {
        entry.hidden = true;
      }
      if (r.custom_title) {
        entry.customTitle = r.custom_title;
      }
      sessions[r.session_id] = entry;
    }
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      sessions,
    };
  }

  importMetadataSnapshot(snapshot: MetadataSnapshotV1): number {
    let updated = 0;
    const tx = this.db.transaction(() => {
      for (const [sessionId, meta] of Object.entries(snapshot.sessions)) {
        const ok = this.updateSessionMeta(sessionId as SessionId, {
          pinned: meta.pinned,
          hidden: meta.hidden,
          customTitle: meta.customTitle,
        });
        if (ok) {
          updated += 1;
        }
      }
    });
    tx();
    return updated;
  }

  private searchQuickFts(
    query: string,
    params: SearchQuickParams,
    limit: number,
    offset: number,
    sinceIso: string | undefined,
  ): SearchQuickResult {
    const match = escapeFts5Match(query);
    const { sql, bind } = this.buildSearchSessionFilter(params, sinceIso);
    const rows = this.db
      .prepare(
        `WITH ranked AS (
           SELECT m.id AS msg_id,
                  s.session_id,
                  ROW_NUMBER() OVER (
                    PARTITION BY s.session_id
                    ORDER BY m.turn_index DESC, m.seq DESC, m.id DESC
                  ) AS rn
           FROM messages_fts
           JOIN messages m ON m.id = messages_fts.rowid
           JOIN sessions s ON s.session_id = m.session_id
           WHERE messages_fts MATCH ?
             AND (${sql})
             AND s.hidden = 0
         )
         SELECT s.session_id, s.provider, s.title, s.custom_title, s.cwd,
                s.last_modified, s.models_used,
                snippet(messages_fts, 0, '', '', '…', 32) AS preview
         FROM ranked r
         JOIN messages m ON m.id = r.msg_id
         JOIN messages_fts ON messages_fts.rowid = m.id
         JOIN sessions s ON s.session_id = r.session_id
         WHERE r.rn = 1
         ORDER BY s.last_modified DESC
         LIMIT ? OFFSET ?`,
      )
      .all(match, ...bind, limit + 1, offset) as SearchRow[];

    return this.packageSearchResults(rows, limit, offset);
  }

  private searchQuickSessionsOnly(
    query: string,
    params: SearchQuickParams,
    limit: number,
    offset: number,
    sinceIso: string | undefined,
  ): SearchQuickResult {
    const pat = likePatternContains(query);
    const { sql, bind } = this.buildSearchSessionFilter(params, sinceIso);
    const rows = this.db
      .prepare(
        `SELECT s.session_id, s.provider, s.title, s.custom_title, s.cwd,
                s.last_modified, s.models_used,
                substr(COALESCE(s.custom_title, s.title), 1, 120) AS preview
         FROM sessions s
         WHERE s.hidden = 0
           AND (${sql})
           AND (
             s.title LIKE ? ESCAPE '\\' OR
             COALESCE(s.custom_title, '') LIKE ? ESCAPE '\\' OR
             COALESCE(s.cwd, '') LIKE ? ESCAPE '\\' OR
             COALESCE(s.project_path, '') LIKE ? ESCAPE '\\'
           )
         ORDER BY s.last_modified DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...bind, pat, pat, pat, pat, limit + 1, offset) as SearchRow[];

    return this.packageSearchResults(rows, limit, offset);
  }

  private buildSearchSessionFilter(
    params: SearchQuickParams,
    sinceIso: string | undefined,
  ): { sql: string; bind: unknown[] } {
    const parts = ["1=1"];
    const bind: unknown[] = [];
    if (params.tool) {
      parts.push("s.provider = ?");
      bind.push(params.tool);
    }
    if (params.cwd) {
      parts.push("(s.cwd LIKE ? ESCAPE '\\' OR s.project_path LIKE ? ESCAPE '\\')");
      const p = likePatternContains(params.cwd);
      bind.push(p, p);
    }
    const sinceBound =
      params.since !== undefined
        ? parseInclusiveIsoBound(params.since, "since")
        : sinceIso;
    if (sinceBound) {
      parts.push("s.last_modified >= ?");
      bind.push(sinceBound);
    }
    if (params.until !== undefined) {
      const untilBound = parseInclusiveIsoBound(params.until, "until");
      if (untilBound) {
        parts.push("s.last_modified <= ?");
        bind.push(untilBound);
      }
    }
    if (params.model?.trim()) {
      const pat = modelFilterLikePattern(params.model);
      parts.push(
        `(LOWER(COALESCE(s.models_used, '')) LIKE ? ESCAPE '\\' OR EXISTS (
          SELECT 1 FROM messages m_model
          WHERE m_model.session_id = s.session_id
            AND LOWER(COALESCE(m_model.model, '')) LIKE ? ESCAPE '\\'
        ))`,
      );
      bind.push(pat, pat);
    }
    if (params.has_error !== undefined) {
      const err = sqlSessionHasErrorFilter(params.has_error);
      parts.push(err.sql);
    }
    return { sql: parts.join(" AND "), bind };
  }

  private packageSearchResults(
    rows: SearchRow[],
    limit: number,
    offset: number,
  ): SearchQuickResult {
    const hasMore = rows.length > limit;
    const slice = hasMore ? rows.slice(0, limit) : rows;
    const sessions = slice.map((r) => this.searchRowToAnchor(r));
    const result: SearchQuickResult = { sessions };
    if (hasMore) {
      result.nextCursor = encodeOffsetCursor(offset + limit);
    }
    return result;
  }

  private syncFtsSessionTitle(sessionId: SessionId, title: string): void {
    const row = this.getSessionRowById(sessionId);
    const projectPath = row?.project_path ?? row?.cwd ?? "";
    const ids = this.db
      .prepare("SELECT id, text FROM messages WHERE session_id = ?")
      .all(sessionId) as { id: number; text: string }[];
    const delFts = this.db.prepare("DELETE FROM messages_fts WHERE rowid = ?");
    const insertFts = this.db.prepare(
      `INSERT INTO messages_fts(rowid, text, session_title, project_path) VALUES (?, ?, ?, ?)`,
    );
    for (const { id, text } of ids) {
      delFts.run(id);
      insertFts.run(id, text, title, projectPath);
    }
  }

  private getIndexedLatestFileMtimeMs(): number | null {
    const row = this.db
      .prepare("SELECT MAX(file_mtime_ms) AS ms FROM sessions")
      .get() as { ms: number | null };
    if (row?.ms === null || row?.ms === undefined) {
      return null;
    }
    return normalizeFileMtimeMs(row.ms);
  }

  private getSessionRowById(sessionId: SessionId): SessionRow | undefined {
    return this.db.prepare("SELECT * FROM sessions WHERE session_id = ?").get(sessionId) as
      | SessionRow
      | undefined;
  }

  private rowToAnchor(row: SessionRow): SessionAnchor {
    const models = parseJsonArray(row.models_used);
    return {
      sessionId: row.session_id as SessionId,
      provider: row.provider as ProviderId,
      title: row.custom_title ?? row.title,
      cwd: row.cwd ?? undefined,
      lastModified: row.last_modified,
      model: models[0],
      turnCount: row.user_messages + row.ai_messages,
      userMessages: row.user_messages,
      aiMessages: row.ai_messages,
      filesChanged: row.files_changed,
      fileSize: row.file_size,
    };
  }

  private searchRowToAnchor(row: SearchRow): SessionAnchor {
    const models = parseJsonArray(row.models_used);
    return {
      sessionId: row.session_id as SessionId,
      provider: row.provider as ProviderId,
      title: row.custom_title ?? row.title,
      cwd: row.cwd ?? undefined,
      lastModified: row.last_modified,
      preview: row.preview ?? undefined,
      model: models[0],
    };
  }

  private rowToSession(row: SessionRow): NormalizedSession {
    return {
      sessionId: row.session_id as SessionId,
      provider: row.provider as ProviderId,
      rawId: row.raw_id,
      projectPath: row.project_path ?? undefined,
      canonicalProjectPath: row.canonical_project_path ?? undefined,
      cwd: row.cwd ?? undefined,
      title: row.title,
      customTitle: row.custom_title ?? undefined,
      startTime: row.start_time ?? undefined,
      endTime: row.end_time ?? undefined,
      lastModified: row.last_modified,
      filePath: row.file_path,
      sourceFilePath: row.source_file_path ?? undefined,
      fileSize: row.file_size,
      fileMtimeMs: normalizeFileMtimeMs(row.file_mtime_ms),
      parserVersion: row.parser_version,
      sourceMissing: row.source_missing === 1,
      gitBranches: parseJsonArray(row.git_branches),
      modelsUsed: parseJsonArray(row.models_used),
      userMessages: row.user_messages,
      aiMessages: row.ai_messages,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      cacheReadTokens: row.cache_read_tokens,
      cacheCreationTokens: row.cache_creation_tokens,
      totalCost: row.total_cost ?? undefined,
      filesChanged: row.files_changed,
      totalAdditions: row.total_additions,
      totalDeletions: row.total_deletions,
      pinned: row.pinned === 1,
      hidden: row.hidden === 1,
      archived: row.archived === 1,
    };
  }
}

function parseJsonArray(raw: string | null): string[] {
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

function normalizePathForLookup(p: string): string {
  return p.replace(/\\/g, "/");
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

function encodeOffsetCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset }), "utf8").toString("base64url");
}

function decodeOffsetCursor(cursor: string | undefined): number {
  if (!cursor) {
    return 0;
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      o?: number;
    };
    return typeof parsed.o === "number" && parsed.o >= 0 ? parsed.o : 0;
  } catch {
    return 0;
  }
}

interface SessionRow {
  session_id: string;
  provider: string;
  raw_id: string;
  project_path: string | null;
  canonical_project_path: string | null;
  cwd: string | null;
  title: string;
  custom_title: string | null;
  start_time: string | null;
  end_time: string | null;
  last_modified: string;
  file_path: string;
  file_size: number;
  file_mtime_ms: number;
  parser_version: string;
  source_missing: number;
  git_branches: string | null;
  models_used: string | null;
  user_messages: number;
  ai_messages: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  total_cost: number | null;
  files_changed: number;
  total_additions: number;
  total_deletions: number;
  pinned: number;
  hidden: number;
  archived: number;
  source_file_path: string | null;
}

interface MessageRow {
  id: number;
  turn_index: number;
  seq: number;
  role: string;
  timestamp: string | null;
  text: string;
  model: string | null;
  tokens_json: string | null;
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

interface ArchiveRow {
  session_id: string;
  archive_path: string;
  archived_at: string;
  file_size: number;
  sha256: string;
}

interface QuotaRow {
  id: number;
  provider: string;
  recorded_at: string;
  window_label: string | null;
  used_pct: number | null;
  resets_at: string | null;
  raw_json: string;
}

interface ApplyRow {
  id: number;
  session_id: string;
  turn_index: number;
  file_path: string;
  action: string;
  before_sha256: string;
  after_sha256: string;
  backup_path: string;
  applied_at: string;
}

interface FileJoinRow {
  session_id: string;
  turn_index: number;
  operation: string;
  timestamp: string | null;
  provider: string;
  title: string;
  custom_title: string | null;
  last_modified: string;
}

interface UsageRow {
  provider: string;
  session_count: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  total_cost: number;
}