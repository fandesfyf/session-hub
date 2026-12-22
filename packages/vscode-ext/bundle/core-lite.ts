/**
 * Slim @session-hub/core entry for esbuild VSIX bundle (no db / better-sqlite3).
 */
export * from "../../core/src/contracts/common.js";
export * from "../../core/src/contracts/mcp.js";
export * from "../../core/src/contracts/daemon.js";
export * from "../../core/src/contracts/webview.js";

export { getProviderAdapter } from "../../core/src/providers/index.js";