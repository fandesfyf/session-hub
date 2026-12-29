import { likePatternContains, type SessionHubDatabase } from "@session-hub/core";
import type { ProviderId } from "@session-hub/core";

export interface SessionScanRow {
  session_id: string;
  provider: string;
  title: string;
  custom_title: string | null;
  cwd: string | null;
  last_modified: string;
  file_path: string;
  file_mtime_ms: number;
}

export function parseTimeframeSince(tf: string): string | undefined {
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

export function decodeOffsetCursor(cursor: string | undefined): number {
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

export function encodeOffsetCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset }), "utf8").toString("base64url");
}

export function listSessionsForScan(
  db: SessionHubDatabase,
  params: {
    tool?: ProviderId | undefined;
    cwd?: string | undefined;
    sinceIso?: string | undefined;
    untilIso?: string | undefined;
    model?: string | undefined;
    has_error?: boolean | undefined;
    offset: number;
    limit: number;
  },
): { rows: SessionScanRow[]; hasMore: boolean } {
  const clauses = ["hidden = 0"];
  const bind: unknown[] = [];
  if (params.tool) {
    clauses.push("provider = ?");
    bind.push(params.tool);
  }
  if (params.cwd) {
    clauses.push(
      "(cwd LIKE ? ESCAPE '\\' OR project_path LIKE ? ESCAPE '\\' OR canonical_project_path LIKE ? ESCAPE '\\')",
    );
    const pat = likePatternContains(params.cwd);
    bind.push(pat, pat, pat);
  }
  if (params.sinceIso) {
    clauses.push("last_modified >= ?");
    bind.push(params.sinceIso);
  }
  if (params.untilIso) {
    clauses.push("last_modified <= ?");
    bind.push(params.untilIso);
  }
  if (params.model?.trim()) {
    const pat = likePatternContains(params.model.trim().toLowerCase());
    clauses.push(
      `(LOWER(COALESCE(models_used, '')) LIKE ? ESCAPE '\\' OR EXISTS (
        SELECT 1 FROM messages m_model
        WHERE m_model.session_id = sessions.session_id
          AND LOWER(COALESCE(m_model.model, '')) LIKE ? ESCAPE '\\'
      ))`,
    );
    bind.push(pat, pat);
  }
  if (params.has_error !== undefined) {
    const exists = `EXISTS (
      SELECT 1 FROM messages m_err
      WHERE m_err.session_id = sessions.session_id
        AND (
          LOWER(m_err.text) LIKE '%error%' ESCAPE '\\'
          OR LOWER(m_err.text) LIKE '%interrupted%' ESCAPE '\\'
          OR m_err.text LIKE '%"isError":true%'
          OR LOWER(m_err.text) LIKE '%turn interrupted%' ESCAPE '\\'
        )
    )`;
    clauses.push(params.has_error ? exists : `NOT ${exists}`);
  }
  const sql = `
    SELECT session_id, provider, title, custom_title, cwd, last_modified, file_path, file_mtime_ms
    FROM sessions sessions
    WHERE ${clauses.join(" AND ")}
    ORDER BY last_modified DESC
    LIMIT ? OFFSET ?
  `;
  const rows = db
    .getRawDb()
    .prepare(sql)
    .all(...bind, params.limit + 1, params.offset) as SessionScanRow[];
  const hasMore = rows.length > params.limit;
  return { rows: hasMore ? rows.slice(0, params.limit) : rows, hasMore };
}