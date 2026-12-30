import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mergeMcpJson } from "./install.js";
import { uninstallSessionHub } from "./uninstall.js";
import { sessionHubMcpTomlBlock } from "./codex-toml.js";

let prevDataDir: string | undefined;
let tmpHome: string;
let homedirSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  prevDataDir = process.env.SESSION_HUB_DATA_DIR;
  tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "sh-uninst-home-"));
  homedirSpy = vi.spyOn(os, "homedir").mockReturnValue(tmpHome);
  process.env.SESSION_HUB_DATA_DIR = path.join(tmpHome, "share", "session-hub");
  fs.mkdirSync(process.env.SESSION_HUB_DATA_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(process.env.SESSION_HUB_DATA_DIR, "index.db"),
    "fake",
  );
});

afterEach(() => {
  homedirSpy.mockRestore();
  fs.rmSync(tmpHome, { recursive: true, force: true });
  if (prevDataDir === undefined) {
    delete process.env.SESSION_HUB_DATA_DIR;
  } else {
    process.env.SESSION_HUB_DATA_DIR = prevDataDir;
  }
});

describe("uninstallSessionHub", () => {
  it("dry-run reports MCP change without writing or deleting data", async () => {
    const mcpPath = path.join(tmpHome, ".cursor", "mcp.json");
    mergeMcpJson(mcpPath, false);

    const summary = await uninstallSessionHub({
      target: "cursor",
      purgeData: false,
      dryRun: true,
    });
    expect(summary.mcp[0]?.changed).toBe(true);
    expect(summary.data_dir_purged).toBe(false);
    const still = JSON.parse(fs.readFileSync(mcpPath, "utf8")) as {
      mcpServers: Record<string, unknown>;
    };
    expect(still.mcpServers["session-hub"]).toBeDefined();
    expect(fs.existsSync(process.env.SESSION_HUB_DATA_DIR!)).toBe(true);
  });

  it("removes codex toml blocks and deletes empty config file", async () => {
    const codexDir = path.join(tmpHome, ".codex");
    fs.mkdirSync(codexDir, { recursive: true });
    const tomlPath = path.join(codexDir, "config.toml");
    const block = sessionHubMcpTomlBlock({ command: "node", args: ["/x"] });
    fs.writeFileSync(tomlPath, `${block}\n`, "utf8");

    const summary = await uninstallSessionHub({
      target: "codex",
      purgeData: false,
      dryRun: false,
    });
    expect(summary.mcp[0]?.changed).toBe(true);
    expect(fs.existsSync(tomlPath)).toBe(false);
    expect(fs.existsSync(process.env.SESSION_HUB_DATA_DIR!)).toBe(true);
  });

  it("purge-data deletes the data directory", async () => {
    const summary = await uninstallSessionHub({
      target: "cursor",
      purgeData: true,
      dryRun: false,
    });
    expect(summary.data_dir_purged).toBe(true);
    expect(fs.existsSync(process.env.SESSION_HUB_DATA_DIR!)).toBe(false);
  });
});