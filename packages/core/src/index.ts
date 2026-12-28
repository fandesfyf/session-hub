export * from "./types.js";
export * from "./contracts/common.js";
export * from "./contracts/mcp.js";
export * from "./contracts/daemon.js";
export * from "./contracts/webview.js";

export * from "./db/index.js";
export * from "./providers/index.js";
export * from "./services/index.js";
export * from "./daemon-endpoint.js";
export * from "./version-info.js";
export {
  getDefaultProviders,
  runIncrementalScan,
  indexSingleSessionFile,
  type IncrementalScanOptions,
  type IncrementalScanSummary,
  type ScanCursor,
  type ScanProgress,
} from "./indexer.js";

import { readNearestPackageVersion } from "./package-version.js";

export { readNearestPackageVersion };

/** Published @session-hub/core version (from package.json). */
export const SESSION_HUB_CORE_VERSION = readNearestPackageVersion(
  import.meta.url,
);