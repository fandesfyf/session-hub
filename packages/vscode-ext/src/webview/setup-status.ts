import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { VersionTriple } from "@session-hub/core";

function claudeDesktopMcpPath(): string {
  const home = os.homedir();
  if (process.platform === "darwin") {
    return path.join(
      home,
      "Library",
      "Application Support",
      "Claude",
      "claude_desktop_config.json",
    );
  }
  if (process.platform === "win32") {
    const appData =
      process.env.APPDATA ?? path.join(home, "AppData", "Roaming");
    return path.join(appData, "Claude", "claude_desktop_config.json");
  }
  return path.join(home, ".config", "Claude", "claude_desktop_config.json");
}

export interface TargetSetupFlags {
  mcpInstalled: boolean;
  mcpPath: string;
  skillInstalled: boolean;
  skillPath: string;
}

export interface SetupVersionInfo {
  extension: VersionTriple;
  daemon: VersionTriple | null;
  daemonConnected: boolean;
  mismatch: boolean;
}

export interface SetupTargetsStatus {
  cursor: TargetSetupFlags;
  claude: TargetSetupFlags;
  codex: TargetSetupFlags;
}

export interface SetupStatusPayload extends SetupTargetsStatus {
  versionInfo: SetupVersionInfo;
}

function readText(filePath: string): string | undefined {
  try {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, "utf8");
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

function jsonHasSessionHubMcp(filePath: string): boolean {
  const text = readText(filePath);
  if (!text) {
    return false;
  }
  try {
    const data = JSON.parse(text) as { mcpServers?: Record<string, unknown> };
    return Boolean(data.mcpServers?.["session-hub"]);
  } catch {
    return false;
  }
}

function codexTomlHasSessionHubMcp(filePath: string): boolean {
  const text = readText(filePath);
  if (!text) {
    return false;
  }
  return /\[mcp_servers\.session-hub\]/m.test(text);
}

function fileExists(dest: string): boolean {
  try {
    return fs.existsSync(dest);
  } catch {
    return false;
  }
}

/** Checks local MCP + Skill install state (read-only). */
export function collectSetupStatus(): SetupTargetsStatus {
  const home = os.homedir();
  const cursorMcpPath = path.join(home, ".cursor", "mcp.json");
  const cursorSkillPath = path.join(home, ".cursor", "skills", "session-hub", "SKILL.md");
  const claudeMcpPath = claudeDesktopMcpPath();
  const claudeSkillPath = path.join(home, ".claude", "skills", "session-hub", "SKILL.md");
  const codexMcpPath = path.join(home, ".codex", "config.toml");
  const codexSkillPath = path.join(home, ".codex", "skills", "session-hub", "SKILL.md");

  return {
    cursor: {
      mcpInstalled: jsonHasSessionHubMcp(cursorMcpPath),
      mcpPath: cursorMcpPath,
      skillInstalled: fileExists(cursorSkillPath),
      skillPath: cursorSkillPath,
    },
    claude: {
      mcpInstalled: jsonHasSessionHubMcp(claudeMcpPath),
      mcpPath: claudeMcpPath,
      skillInstalled: fileExists(claudeSkillPath),
      skillPath: claudeSkillPath,
    },
    codex: {
      mcpInstalled: codexTomlHasSessionHubMcp(codexMcpPath),
      mcpPath: codexMcpPath,
      skillInstalled: fileExists(codexSkillPath),
      skillPath: codexSkillPath,
    },
  };
}
