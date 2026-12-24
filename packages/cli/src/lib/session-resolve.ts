import type { ProviderId, SessionId, SessionIdResolution } from "@session-hub/core";
import type { SessionHubDatabase } from "@session-hub/core";
import { likePatternContains } from "@session-hub/core";

export function requireSessionId(
  resolution: SessionIdResolution,
  label = "session",
): SessionId {
  if (resolution.sessionId) {
    return resolution.sessionId;
  }
  const parts: string[] = [];
  if (resolution.error) {
    parts.push(resolution.error);
  }
  if (resolution.candidates?.length) {
    parts.push(
      "Candidates:",
      ...resolution.candidates.map(
        (c) => `  ${c.sessionId} — ${c.title} (${c.lastModified})`,
      ),
    );
  }
  throw new Error(parts.join("\n") || `Could not resolve ${label}`);
}

interface LastSessionParams {
  tool: ProviderId;
  cwd?: string | undefined;
  excludeSessionId?: string | undefined;
}

const FRESH_SESSION_MS = 8_000;

export function findLastSession(
  db: SessionHubDatabase,
  params: LastSessionParams,
): SessionId | undefined {
  const raw = db.getRawDb();
  const clauses = ["provider = ?", "hidden = 0"];
  const bind: unknown[] = [params.tool];
  if (params.cwd) {
    const pat = likePatternContains(params.cwd);
    clauses.push(
      "(cwd LIKE ? ESCAPE '\\' OR project_path LIKE ? ESCAPE '\\' OR canonical_project_path LIKE ? ESCAPE '\\')",
    );
    bind.push(pat, pat, pat);
  }
  const rows = raw
    .prepare(
      `SELECT session_id, last_modified, user_messages, ai_messages FROM sessions
       WHERE ${clauses.join(" AND ")}
       ORDER BY last_modified DESC
       LIMIT 20`,
    )
    .all(...bind) as {
    session_id: string;
    last_modified: string;
    user_messages: number;
    ai_messages: number;
  }[];

  const filtered = rows.filter(
    (r) =>
      (!params.excludeSessionId || r.session_id !== params.excludeSessionId) &&
      r.user_messages + r.ai_messages > 0,
  );
  if (filtered.length === 0) {
    return undefined;
  }

  let pick = filtered[0]!;
  if (filtered.length >= 2) {
    const latestMs = Date.parse(pick.last_modified);
    const age = Date.now() - latestMs;
    if (!Number.isNaN(latestMs) && age >= 0 && age < FRESH_SESSION_MS) {
      pick = filtered[1]!;
    }
  }
  return pick.session_id as SessionId;
}