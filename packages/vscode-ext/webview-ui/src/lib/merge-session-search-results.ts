import type { SessionAnchor, SessionId } from "../types.js";

export const SIDEBAR_BODY_SEARCH_MIN_LEN = 2;

export function shouldRunSidebarSearchPreview(trimmedQuery: string): boolean {
  if (!trimmedQuery || trimmedQuery.startsWith("@")) {
    return false;
  }
  return trimmedQuery.length >= SIDEBAR_BODY_SEARCH_MIN_LEN;
}

export function sessionMatchesLocalFields(session: SessionAnchor, query: string): boolean {
  const q = query.toLowerCase();
  return (
    session.title.toLowerCase().includes(q) ||
    (session.preview?.toLowerCase().includes(q) ?? false) ||
    (session.cwd?.toLowerCase().includes(q) ?? false) ||
    session.provider.toLowerCase().includes(q) ||
    (session.model?.toLowerCase().includes(q) ?? false)
  );
}

/** Merge local title/metadata hits with daemon quick-search body hits (dedupe by session_id). */
export function mergeSessionSearchResults(
  loadedById: Map<SessionId, SessionAnchor>,
  localMatched: SessionAnchor[],
  remoteMatched: SessionAnchor[],
  query: string,
): SessionAnchor[] {
  const q = query.toLowerCase();
  const remoteById = new Map(remoteMatched.map((s) => [s.session_id, s]));
  const seen = new Set<SessionId>();
  const out: SessionAnchor[] = [];

  for (const s of localMatched) {
    seen.add(s.session_id);
    const remote = remoteById.get(s.session_id);
    const titleHit = s.title.toLowerCase().includes(q);
    if (remote?.preview && !titleHit) {
      out.push({ ...s, preview: remote.preview });
    } else {
      out.push(s);
    }
  }

  for (const remote of remoteMatched) {
    if (seen.has(remote.session_id)) {
      continue;
    }
    const loaded = loadedById.get(remote.session_id);
    out.push(
      loaded ? { ...loaded, preview: remote.preview ?? loaded.preview } : remote,
    );
    seen.add(remote.session_id);
  }

  return out;
}