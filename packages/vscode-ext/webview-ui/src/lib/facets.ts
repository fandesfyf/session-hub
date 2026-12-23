import { PRIMARY_PROVIDER_IDS, type ProviderId, type SessionAnchor, type SessionListFacets } from "../types.js";

const PROVIDER_LABELS: Record<ProviderId, string> = {
  cursor: "Grok Build",
  codex: "Codex CLI",
  claude: "Claude Code",
  antigravity: "Antigravity",
  grok: "Grok",
};

export function providerLabel(id: ProviderId): string {
  return PROVIDER_LABELS[id];
}

export function buildFacetsFromSessions(
  sessions: SessionAnchor[],
  totalCount?: number,
): SessionListFacets {
  const byProvider = {} as SessionListFacets["byProvider"];
  for (const p of PRIMARY_PROVIDER_IDS) {
    byProvider[p] = { count: 0, models: {} };
  }
  for (const s of sessions) {
    const bucket = byProvider[s.provider];
    bucket.count += 1;
    const model = s.model?.trim() || "（未知模型）";
    bucket.models[model] = (bucket.models[model] ?? 0) + 1;
  }
  return {
    totalSessions: totalCount ?? sessions.length,
    byProvider,
  };
}

export function mergeFacets(
  fromHost: SessionListFacets | undefined,
  sessions: SessionAnchor[],
  totalCount?: number,
): SessionListFacets {
  if (fromHost) return fromHost;
  return buildFacetsFromSessions(sessions, totalCount);
}