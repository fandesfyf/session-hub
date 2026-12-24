import type {
  IndexFreshness,
  SearchSessionsOutput,
  SessionAnchor,
} from "@session-hub/core";

export function toWireAnchor(a: SessionAnchor): SearchSessionsOutput["sessions"][number] {
  const messageCount =
    a.userMessages !== undefined || a.aiMessages !== undefined
      ? (a.userMessages ?? 0) + (a.aiMessages ?? 0)
      : a.turnCount;
  return {
    session_id: a.sessionId,
    provider: a.provider,
    title: a.title,
    cwd: a.cwd,
    last_modified: a.lastModified,
    preview: a.preview,
    turn_count: a.turnCount,
    model: a.model,
    message_count: messageCount,
    files_changed: a.filesChanged,
    file_size: a.fileSize,
  };
}

export function toWireFreshness(f: IndexFreshness): SearchSessionsOutput["index_freshness"] {
  return {
    disk_latest_mtime_ms: f.diskLatestMtimeMs,
    indexed_latest_turn_time_ms: f.indexedLatestTurnTimeMs,
    possibly_stale: f.possiblyStale,
    last_scan_at: f.lastScanAt,
  };
}