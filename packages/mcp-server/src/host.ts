import {
  runIncrementalScan,
  type IncrementalScanOptions,
  type SessionHubDatabase,
} from "@session-hub/core";

export interface McpToolHost {
  db: SessionHubDatabase;
  /** When false, skip refreshIfStale before reads (tests). */
  autoRefresh?: boolean | undefined;
  refreshCooldownMs?: number | undefined;
  scanOptions?: IncrementalScanOptions | undefined;
  /** Override deep/grep scan deadline (ms). */
  scanTimeoutMs?: number | undefined;
  /** Opt-in SQLite metadata mutations (default false). */
  writeToolsEnabled?: boolean | undefined;
}

export async function refreshIndexIfNeeded(
  host: McpToolHost,
  scanFn: () => void | Promise<void>,
): Promise<void> {
  if (host.autoRefresh === false) {
    return;
  }
  await host.db.refreshIfStale(scanFn, host.refreshCooldownMs ?? 2000);
}

export function defaultScanFn(host: McpToolHost): () => Promise<void> {
  return async () => {
    await runIncrementalScan(host.db, host.scanOptions);
  };
}