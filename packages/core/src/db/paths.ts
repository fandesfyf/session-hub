import os from "node:os";
import path from "node:path";

/** Default SQLite index path under XDG-style data dir. */
export function defaultDataDir(): string {
  return path.join(os.homedir(), ".local", "share", "session-hub");
}

/** Honor SESSION_HUB_DATA_DIR for all hub-local data (DB, archives, forks, exports). */
export function resolveDataDir(): string {
  return process.env.SESSION_HUB_DATA_DIR ?? defaultDataDir();
}

/**
 * Resolve DB file path: explicit arg > SESSION_HUB_DB_PATH > SESSION_HUB_DATA_DIR/index.db.
 */
export function resolveDbPath(explicitPath?: string): string {
  if (explicitPath !== undefined && explicitPath.length > 0) {
    return explicitPath;
  }
  const envDb = process.env.SESSION_HUB_DB_PATH;
  if (envDb !== undefined && envDb.length > 0) {
    return envDb;
  }
  const dataDir = process.env.SESSION_HUB_DATA_DIR ?? defaultDataDir();
  return path.join(dataDir, "index.db");
}