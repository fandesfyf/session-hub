/**
 * Slim @session-hub/core entry for esbuild VSIX bundle (no db / better-sqlite3).
 */
export * from "../../core/src/contracts/common.js";
export * from "../../core/src/contracts/mcp.js";
export * from "../../core/src/contracts/daemon.js";
export * from "../../core/src/contracts/webview.js";

export { getProviderAdapter } from "../../core/src/providers/index.js";
export {
  buildAntigravityResumeCommand,
  buildCodexResumeCommand,
  buildCursorResumeCommand,
  buildGrokResumeCommand,
  wrapResumeWithCd,
} from "../../core/src/providers/resume-commands.js";
export * from "../../core/src/daemon-endpoint.js";
export * from "../../core/src/version-info.js";