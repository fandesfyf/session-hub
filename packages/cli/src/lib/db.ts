import {
  SessionHubDatabase,
  resolveDbPath,
  runIncrementalScan,
} from "@session-hub/core";

let shared: SessionHubDatabase | null = null;

export function openDb(): SessionHubDatabase {
  if (!shared) {
    shared = new SessionHubDatabase({ dbPath: resolveDbPath() });
  }
  return shared;
}

export function openDbAt(dbPath: string): SessionHubDatabase {
  return new SessionHubDatabase({ dbPath });
}

export function closeSharedDb(): void {
  shared?.close();
  shared = null;
}

export async function refreshIndex(
  db: SessionHubDatabase,
  full = false,
): Promise<void> {
  if (process.env.SESSION_HUB_SKIP_REFRESH === "1") {
    return;
  }
  await db.refreshIfStale(async () => {
    await runIncrementalScan(db, full ? { full: true } : undefined);
  });
}