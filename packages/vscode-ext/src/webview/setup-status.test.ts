import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  collectSetupStatus,
  removeSessionHubMcp,
  removeSessionHubSkill,
} from "./setup-status.js";

describe("collectSetupStatus", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("labels Claude Desktop config path on disk", () => {
    const status = collectSetupStatus();
    if (process.platform === "darwin") {
      expect(status.claude.mcpPath).toContain("Application Support/Claude");
    } else if (process.platform === "win32") {
      expect(status.claude.mcpPath).toMatch(/Claude[\\/]claude_desktop_config\.json$/);
    } else {
      expect(status.claude.mcpPath).toMatch(/\.config\/Claude\/claude_desktop_config\.json$/);
    }
    expect(status.cursor.skills.map((s) => s.id)).toEqual([
      "session-hub",
      "session-handoff",
    ]);
  });

  it("removes session-hub MCP from JSON and TOML and removes a single skill", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sh-setup-test-"));
    try {
      vi.spyOn(os, "homedir").mockReturnValue(tmp);

      const cursorMcp = path.join(tmp, ".cursor", "mcp.json");
      fs.mkdirSync(path.dirname(cursorMcp), { recursive: true });
      fs.writeFileSync(
        cursorMcp,
        JSON.stringify({ mcpServers: { "session-hub": { command: "node" }, other: { command: "x" } } }),
      );
      const rmCursor = removeSessionHubMcp("cursor");
      expect(rmCursor.removed).toBe(true);
      const parsed = JSON.parse(fs.readFileSync(cursorMcp, "utf8")) as { mcpServers: Record<string, unknown> };
      expect(parsed.mcpServers["session-hub"]).toBeUndefined();
      expect(parsed.mcpServers.other).toBeDefined();

      const codexToml = path.join(tmp, ".codex", "config.toml");
      fs.mkdirSync(path.dirname(codexToml), { recursive: true });
      fs.writeFileSync(
        codexToml,
        '[model]\nname = "o3"\n\n[mcp_servers.session-hub]\ncommand = "node"\nargs = []\n\n[mcp_servers.other]\ncommand = "y"\n',
      );
      const rmCodex = removeSessionHubMcp("codex");
      expect(rmCodex.removed).toBe(true);
      const nextToml = fs.readFileSync(codexToml, "utf8");
      expect(nextToml).not.toContain("mcp_servers.session-hub");
      expect(nextToml).toContain("[mcp_servers.other]");

      const handoff = path.join(tmp, ".cursor", "skills", "session-handoff", "SKILL.md");
      fs.mkdirSync(path.dirname(handoff), { recursive: true });
      fs.writeFileSync(handoff, "---\nname: session-handoff\n---\n");
      const hub = path.join(tmp, ".cursor", "skills", "session-hub", "SKILL.md");
      fs.mkdirSync(path.dirname(hub), { recursive: true });
      fs.writeFileSync(hub, "---\nname: session-hub\n---\n");

      const rmSkill = removeSessionHubSkill("cursor", "session-handoff");
      expect(rmSkill.removed).toBe(true);
      const st = collectSetupStatus();
      expect(st.cursor.skills.find((s) => s.id === "session-handoff")?.installed).toBe(false);
      expect(st.cursor.skills.find((s) => s.id === "session-hub")?.installed).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});