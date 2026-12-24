import { describe, expect, it } from "vitest";

import { collectSetupStatus } from "./setup-status.js";

describe("collectSetupStatus", () => {
  it("labels Claude Desktop config path on disk", () => {
    const status = collectSetupStatus();
    if (process.platform === "darwin") {
      expect(status.claude.mcpPath).toContain("Application Support/Claude");
    } else if (process.platform === "win32") {
      expect(status.claude.mcpPath).toMatch(/Claude[\\/]claude_desktop_config\.json$/);
    } else {
      expect(status.claude.mcpPath).toMatch(/\.config\/Claude\/claude_desktop_config\.json$/);
    }
  });
});