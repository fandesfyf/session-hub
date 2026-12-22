import { describe, expect, it } from "vitest";
import { listMcpToolNames } from "./index.js";

describe("@session-hub/mcp-server", () => {
  it("re-exports MCP tool names from core", () => {
    expect(listMcpToolNames()).toHaveLength(7);
  });
});