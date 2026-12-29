#!/usr/bin/env node
import fs from "node:fs";
import { fileURLToPath } from "node:url";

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
export { createSessionHubMcpServer, listRegisteredMcpToolNames } from "./server.js";
export { resolveWriteToolsEnabled, WRITE_TOOLS_DISABLED_CODE } from "./write-gate.js";
export {
  listRecentSessions,
  searchSessions,
  getContext,
  getSession,
  grepSessions,
  getSessionChanges,
  getFileSessions,
  exportSessionMarkdownTool,
  renameSession,
  pinSession,
  hideSession,
  executeMcpTool,
} from "./tools.js";
export { runMcpCli, type CliOptions } from "./cli.js";

/** Wave 2: MCP tool names (from core contracts). */
export function listMcpToolNames(): readonly string[] {
  return MCP_TOOL_NAMES;
}

function isMcpCliMain(argv1: string | undefined): boolean {
  if (!argv1) return false;
  try {
    return fs.realpathSync(argv1) === fileURLToPath(import.meta.url);
  } catch {
    return (
      argv1.endsWith("/dist/index.js") || argv1.endsWith("/src/index.ts")
    );
  }
}

if (isMcpCliMain(process.argv[1])) {
  runMcpCli(process.argv.slice(2)).catch((err: unknown) => {
    console.error("[session-hub-mcp] fatal:", err);
    process.exit(1);
  });
}