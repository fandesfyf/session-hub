import type { ProviderId, SessionHubDatabase, SessionId } from "@session-hub/core";

import { ToolInputError } from "./errors.js";
import { candidatesToMcp } from "./format.js";

/** Seconds — skip brand-new sessions for `which:last` when an older candidate exists. */
export const FRESH_SESSION_SKIP_SECONDS = 5;

export function requireSessionId(
  db: SessionHubDatabase,
  identifier: string,
  toolHint?: ProviderId,
): SessionId {
  const res = db.resolveSessionId(identifier, toolHint);
  if (res.sessionId) {
    return res.sessionId;
  }
  if (res.candidates?.length) {
    throw new ToolInputError(
      res.error ?? "Ambiguous session identifier",
      { candidates: candidatesToMcp(res.candidates) },
    );
  }
  throw new ToolInputError(res.error ?? "Session not found");
}

export function resolveLastSessionId(
  db: SessionHubDatabase,
  params: {
    tool: ProviderId;
    cwd?: string | undefined;
    exclude_session_id?: string | undefined;
  },
): SessionId {
  const candidates = db.listRecentSessions({
    tool: params.tool,
    cwd: params.cwd,
    limit: 15,
  });

  const filtered = candidates.filter((c) => {
    if (params.exclude_session_id && c.sessionId === params.exclude_session_id) {
      return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    throw new ToolInputError(`No recent session for tool ${params.tool}`);
  }

  const now = Date.now();
  const freshMs = FRESH_SESSION_SKIP_SECONDS * 1000;
  const top = filtered[0]!;
  const topAge = now - Date.parse(top.lastModified);

  if (filtered.length > 1 && topAge >= 0 && topAge < freshMs) {
    return filtered[1]!.sessionId;
  }

  return top.sessionId;
}

export function resolveSessionFromInput(
  db: SessionHubDatabase,
  input: {
    session_id?: string | undefined;
    tool?: ProviderId | undefined;
    which?: "last" | undefined;
    cwd?: string | undefined;
    exclude_session_id?: string | undefined;
  },
): SessionId {
  if (input.which === "last") {
    if (!input.tool) {
      throw new ToolInputError('which:"last" requires tool');
    }
    return resolveLastSessionId(db, {
      tool: input.tool,
      cwd: input.cwd,
      exclude_session_id: input.exclude_session_id,
    });
  }
  if (!input.session_id) {
    throw new ToolInputError('Provide session_id or { tool, which: "last" }');
  }
  return requireSessionId(db, input.session_id, input.tool);
}