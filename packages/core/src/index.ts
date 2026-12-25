export * from "./types.js";
export * from "./contracts/common.js";
export * from "./contracts/mcp.js";
export * from "./contracts/daemon.js";
export * from "./contracts/webview.js";

export * from "./db/index.js";
export * from "./providers/index.js";
export * from "./services/index.js";
export * from "./daemon-endpoint.js";
export {
  getDefaultProviders,
  runIncrementalScan,
  indexSingleSessionFile,
  type IncrementalScanOptions,
  type IncrementalScanSummary,
  type ScanCursor,
  type ScanProgress,
} from "./indexer.js";

/** Monorepo package marker for smoke tests. */
export const SESSION_HUB_CORE_VERSION = "0.0.0";