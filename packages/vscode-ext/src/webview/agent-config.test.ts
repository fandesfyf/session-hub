import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  collectAgentOpenPaths,
  isPathUnderRoots,
  scanAgentConfigs,
} from "./agent-config.js";

describe("scanAgentConfigs", () => {
  let tmp = "";

  afterEach(() => {
    if (tmp) {
      fs.rmSync(tmp, { recursive: true, force: true });
      tmp = "";
    }
  });

  it("finds cursor skills, rules, and redacts MCP env values", () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shub-agent-"));
    const home = path.join(tmp, "home");
    const ws = path.join(tmp, "ws");
    fs.mkdirSync(path.join(home, ".cursor", "skills", "demo-skill"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".cursor", "skills", "demo-skill", "SKILL.md"),
      "---\nname: demo\ndescription: A demo skill\n---\n# Demo\n",
    );
    fs.mkdirSync(path.join(home, ".cursor", "rules"), { recursive: true });
    fs.writeFileSync(path.join(home, ".cursor", "rules", "lint.mdc"), "# Lint rules\n");
    fs.writeFileSync(
      path.join(home, ".cursor", "mcp.json"),
      JSON.stringify({
        mcpServers: {
          testSrv: {
            command: "node",
            args: ["server.js"],
            env: { API_KEY: "secret-should-not-leak" },
          },
          remote: { url: "https://api.example.com/mcp?token=abc" },
        },
      }),
    );
    fs.mkdirSync(ws, { recursive: true });
    fs.writeFileSync(path.join(ws, ".cursorrules"), "# Project rules\n");

    const payload = scanAgentConfigs({ homeDir: home, workspaceFolders: [ws] });
    expect(payload.skills.some((s) => s.name === "demo" && s.provider === "cursor")).toBe(true);
    expect(payload.rules.some((r) => r.name === "lint" && r.scope === "global")).toBe(true);
    expect(payload.rules.some((r) => r.path.endsWith(".cursorrules"))).toBe(true);

    const mcp = payload.mcp.find((m) => m.name === "testSrv");
    expect(mcp?.envKeys).toEqual(["API_KEY"]);
    expect(JSON.stringify(mcp)).not.toContain("secret-should-not-leak");

    const remote = payload.mcp.find((m) => m.name === "remote");
    expect(remote?.url).toBe("https://api.example.com/mcp");

    const paths = collectAgentOpenPaths(payload);
    expect(paths.size).toBeGreaterThan(0);
    expect(isPathUnderRoots(mcp!.configPath, [home, ws])).toBe(true);
  });

  it("returns partial results when a skill root is unreadable", () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shub-agent-"));
    const home = path.join(tmp, "home");
    fs.mkdirSync(path.join(home, ".cursor", "skills"), { recursive: true });
    const payload = scanAgentConfigs({ homeDir: home, workspaceFolders: [] });
    expect(payload.skills).toEqual([]);
    expect(payload.scanError).toBeUndefined();
  });

  it("parses codex config.toml mcp_servers", () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shub-agent-"));
    const home = path.join(tmp, "home");
    fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".codex", "config.toml"),
      '[mcp_servers.my_tool]\ncommand = "shub-mcp"\n',
    );
    const payload = scanAgentConfigs({ homeDir: home, workspaceFolders: [] });
    const entry = payload.mcp.find((m) => m.name === "my_tool" && m.provider === "codex");
    expect(entry?.command).toBe("shub-mcp");
    expect(entry?.transport).toBe("stdio");
  });
});