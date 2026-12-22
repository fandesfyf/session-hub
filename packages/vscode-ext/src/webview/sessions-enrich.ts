import type { ProviderId, SearchSessionsOutput } from "@session-hub/core";
import type { SessionId } from "@session-hub/core";

import type { SessionMetaStore } from "../session-meta-store.js";

export type EnrichedSessionRow =
  SearchSessionsOutput["sessions"][number] & {
    project_path?: string;
    pinned?: boolean;
    hidden?: boolean;
    cost_usd?: number;
  };

export function enrichSessions(
  sessions: SearchSessionsOutput["sessions"],
  metaStore: SessionMetaStore,
): EnrichedSessionRow[] {
  return sessions.map((s) => {
    const id = s.session_id as SessionId;
    const meta = metaStore.get(id);
    return {
      ...s,
      project_path: s.cwd,
      pinned: meta.pinned ?? false,
      hidden: meta.hidden ?? false,
    };
  });
}

export function filterSessionsByQuery(
  sessions: EnrichedSessionRow[],
  query: string | undefined,
): EnrichedSessionRow[] {
  const q = query?.trim().toLowerCase();
  if (!q) {
    return sessions;
  }
  return sessions.filter(
    (s) =>
      s.title.toLowerCase().includes(q) ||
      s.session_id.toLowerCase().includes(q) ||
      (s.cwd?.toLowerCase().includes(q) ?? false) ||
      (s.project_path?.toLowerCase().includes(q) ?? false) ||
      (s.provider as ProviderId).toLowerCase().includes(q),
  );
}