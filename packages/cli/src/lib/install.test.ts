import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  installMcp,
  installSkill,
  listBundledSkillIds,
  mergeMcpJson,
  parseInstallTarget,
  resolveMcpServerLaunch,
  skillSourcePath,
} from "./install.js";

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

  it("skillSourcePath resolves bundled asset or monorepo fallback", () => {
    const p = skillSourcePath();
    expect(fs.existsSync(p)).toBe(true);
    expect(p).toMatch(/SKILL\.md$/);
  });

  it("lists bundled skills including session-handoff when assets exist", () => {
    const ids = listBundledSkillIds();
    expect(ids).toContain("session-hub");
    const handoff = skillSourcePath("session-handoff");
    if (fs.existsSync(handoff)) {
      expect(ids).toContain("session-handoff");
      const text = fs.readFileSync(handoff, "utf8");
      expect(text).toMatch(/^---\r?\nname:\s*session-handoff/m);
    }
  });
});

describe("resolveMcpServerLaunch", () => {
  it("prefers monorepo dist entry when present", () => {
    const launch = resolveMcpServerLaunch();
    const monorepoEntry = (launch.args[0] ?? "").replace(/\\/g, "/");
    if (launch.command === "node" && monorepoEntry.includes("packages/mcp-server")) {
      expect(fs.existsSync(monorepoEntry)).toBe(true);
    } else {
      expect(launch.command).toBe("npx");
      expect(launch.args).toEqual(["-y", "@session-hub/mcp-server"]);
    }
  });
});

describe("installMcp", () => {
  it("mergeMcpJson is idempotent after a real write in an isolated dir", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shub-mcp-"));
    try {
      const file = path.join(dir, "mcp.json");
      expect(mergeMcpJson(file, true).changed).toBe(true);
      expect(fs.existsSync(file)).toBe(false);
      expect(mergeMcpJson(file, false).changed).toBe(true);
      expect(fs.existsSync(file)).toBe(true);
      expect(mergeMcpJson(file, false).changed).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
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