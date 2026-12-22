import { MCP_TOOL_NAMES } from "@session-hub/core";

/** Wave 2: wire @modelcontextprotocol/sdk and core index APIs. */
export function listMcpToolNames(): readonly string[] {
  return MCP_TOOL_NAMES;
}