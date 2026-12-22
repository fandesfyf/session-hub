#!/usr/bin/env node
import { MCP_TOOL_NAMES } from "@session-hub/core";

import { runMcpCli } from "./cli.js";

export { ToolInputError, toolErrorPayload } from "./errors.js";
export {
  anchorToMcp,
  freshnessToMcp,
  wrapUntrustedHistory,
  HISTORY_SAFETY_PREAMBLE,
  serializeToolResult,
} from "./format.js";
export type { McpToolHost } from "./host.js";
export { refreshIndexIfNeeded, defaultScanFn } from "./host.js";
export { createSessionHubMcpServer } from "./server.js";
export {
  listRecentSessions,
  searchSessions,
  getContext,
  getSession,
  grepSessions,
  getSessionChanges,
  getFileSessions,
  executeMcpTool,
} from "./tools.js";
export { runMcpCli, type CliOptions } from "./cli.js";

/** Wave 2: MCP tool names (from core contracts). */
export function listMcpToolNames(): readonly string[] {
  return MCP_TOOL_NAMES;
}

const isMain =
  process.argv[1]?.endsWith("/dist/index.js") ||
  process.argv[1]?.endsWith("/src/index.ts");

if (isMain) {
  runMcpCli(process.argv.slice(2)).catch((err: unknown) => {
    console.error("[session-hub-mcp] fatal:", err);
    process.exit(1);
  });
}