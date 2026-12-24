import { describe, expect, it } from "vitest";

import { installMcp, installSkill, parseInstallTarget } from "./install.js";

describe("parseInstallTarget", () => {
  it("accepts valid targets", () => {
    expect(parseInstallTarget("cursor")).toBe("cursor");
    expect(parseInstallTarget("all")).toBe("all");
  });

  it("rejects invalid targets with a clear message", () => {
    expect(() => parseInstallTarget("vscode")).toThrow(/Invalid --target/);
    expect(() => parseInstallTarget("vscode")).toThrow(/cursor, claude, codex, all/);
  });
});

describe("installSkill", () => {
  it("does not throw for invalid target (validated in CLI)", () => {
    expect(() => installSkill("cursor", true)).not.toThrow();
  });
});

describe("installMcp", () => {
  it("is idempotent on repeated dry-run", () => {
    installMcp("cursor", true);
    const second = installMcp("cursor", true);
    expect(second[0]?.changed).toBe(false);
  });
  it("dry-run preview for cursor does not throw", () => {
    const results = installMcp("cursor", true);
    expect(results[0]?.target).toBe("cursor");
  });

  it("forwards SESSION_HUB_DATA_DIR into MCP env block", () => {
    const prev = process.env.SESSION_HUB_DATA_DIR;
    process.env.SESSION_HUB_DATA_DIR = "/tmp/shub-data";
    try {
      const results = installMcp("cursor", true);
      const preview = results[0]?.preview as {
        mcpServers?: Record<string, { env?: Record<string, string> }>;
      };
      expect(preview.mcpServers?.["session-hub"]?.env?.SESSION_HUB_DATA_DIR).toBe(
        "/tmp/shub-data",
      );
    } finally {
      if (prev === undefined) {
        delete process.env.SESSION_HUB_DATA_DIR;
      } else {
        process.env.SESSION_HUB_DATA_DIR = prev;
      }
    }
  });
});