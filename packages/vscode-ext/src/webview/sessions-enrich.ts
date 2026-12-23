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

export interface ModelFacet {
  model: string;
  count: number;
}

export interface ProviderFacet {
  provider: ProviderId;
  count: number;
  models: ModelFacet[];
}

export interface SessionsListFilters {
  tool?: ProviderId | undefined;
  cwd?: string | undefined;
  query?: string | undefined;
  model?: string | undefined;
  includeHidden?: boolean | undefined;
}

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
      (s.provider as ProviderId).toLowerCase().includes(q) ||
      (s.model?.toLowerCase().includes(q) ?? false),
  );
}

export function filterSessionsByModel(
  sessions: EnrichedSessionRow[],
  model: string | undefined,
): EnrichedSessionRow[] {
  const m = model?.trim();
  if (!m) {
    return sessions;
  }
  return sessions.filter((s) => s.model === m);
}

export function hasActiveListFilters(filters: SessionsListFilters): boolean {
  return Boolean(
    filters.tool ||
      filters.cwd ||
      filters.model?.trim() ||
      filters.query?.trim() ||
      filters.includeHidden,
  );
}

export function buildSessionFacets(sessions: EnrichedSessionRow[]): ProviderFacet[] {
  const byProvider = new Map<
    ProviderId,
    { count: number; models: Map<string, number> }
  >();

  for (const s of sessions) {
    const p = s.provider as ProviderId;
    let bucket = byProvider.get(p);
    if (!bucket) {
      bucket = { count: 0, models: new Map() };
      byProvider.set(p, bucket);
    }
    bucket.count += 1;
    const model = s.model?.trim() || "(unknown)";
    bucket.models.set(model, (bucket.models.get(model) ?? 0) + 1);
  }

  return [...byProvider.entries()]
    .map(([provider, data]) => ({
      provider,
      count: data.count,
      models: [...data.models.entries()]
        .map(([model, count]) => ({ model, count }))
        .sort((a, b) => b.count - a.count),
    }))
    .sort((a, b) => b.count - a.count);
}

export function providerFromSessionId(sessionId: SessionId): ProviderId | undefined {
  const colon = sessionId.indexOf(":");
  if (colon < 1) {
    return undefined;
  }
  return sessionId.slice(0, colon) as ProviderId;
}