import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { VersionTriple } from "@session-hub/core";
import type { ShubChannelInfo } from "./shub-channel.js";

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

export const BUNDLED_SKILL_IDS = ["session-hub", "session-handoff"] as const;
export type BundledSkillId = (typeof BUNDLED_SKILL_IDS)[number];

export type SetupSingleTarget = "cursor" | "claude" | "codex";

export interface SetupSkillStatus {
  id: BundledSkillId;
  installed: boolean;
  path: string;
}

export interface TargetSetupFlags {
  mcpInstalled: boolean;
  mcpPath: string;
  skillInstalled: boolean;
  skillPath: string;
  skills: SetupSkillStatus[];
}

export interface SetupVersionInfo {
  extension: VersionTriple;
  daemon: VersionTriple | null;
  daemonConnected: boolean;
  mismatch: boolean;
  shubChannel?: ShubChannelInfo;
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

function skillDirFor(target: SetupSingleTarget, skillId: BundledSkillId): string {
  const home = os.homedir();
  const root =
    target === "cursor"
      ? path.join(home, ".cursor", "skills")
      : target === "claude"
        ? path.join(home, ".claude", "skills")
        : path.join(home, ".codex", "skills");
  return path.join(root, skillId);
}

function collectSkills(target: SetupSingleTarget): SetupSkillStatus[] {
  return BUNDLED_SKILL_IDS.map((id) => {
    const filePath = path.join(skillDirFor(target, id), "SKILL.md");
    return {
      id,
      installed: fileExists(filePath),
      path: filePath,
    };
  });
}

function mcpConfigPathFor(target: SetupSingleTarget): string {
  const home = os.homedir();
  if (target === "cursor") {
    return path.join(home, ".cursor", "mcp.json");
  }
  if (target === "claude") {
    return claudeDesktopMcpPath();
  }
  return path.join(home, ".codex", "config.toml");
}

/** Removes only the `session-hub` entry from a client MCP config. */
export function removeSessionHubMcp(target: SetupSingleTarget): {
  configPath: string;
  removed: boolean;
} {
  const configPath = mcpConfigPathFor(target);
  const text = readText(configPath);
  if (!text) {
    return { configPath, removed: false };
  }
  if (target === "codex") {
    const lines = text.split("\n");
    const out: string[] = [];
    let skipping = false;
    let removed = false;
    for (const line of lines) {
      const m = /^\[([^\]]+)\]\s*$/.exec(line.trim());
      if (m) {
        const header = m[1]!;
        if (
          header === "mcp_servers.session-hub" ||
          header === "mcp_servers.session-hub.env"
        ) {
          skipping = true;
          removed = true;
          continue;
        }
        skipping = false;
      }
      if (!skipping) {
        out.push(line);
      }
    }
    if (removed) {
      const next = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
      fs.writeFileSync(configPath, next ? `${next}\n` : "", "utf8");
    }
    return { configPath, removed };
  }
  try {
    const data = JSON.parse(text) as Record<string, unknown>;
    const servers = data.mcpServers as Record<string, unknown> | undefined;
    if (!servers || !("session-hub" in servers)) {
      return { configPath, removed: false };
    }
    const nextServers = { ...servers };
    delete nextServers["session-hub"];
    const next = { ...data, mcpServers: nextServers };
    fs.writeFileSync(configPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    return { configPath, removed: true };
  } catch {
    return { configPath, removed: false };
  }
}

/** Removes a single bundled skill directory for the given target. */
export function removeSessionHubSkill(
  target: SetupSingleTarget,
  skillId: BundledSkillId,
): { dest: string; removed: boolean } {
  const dir = skillDirFor(target, skillId);
  if (!fileExists(dir)) {
    return { dest: dir, removed: false };
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return { dest: dir, removed: true };
}

/** Checks local MCP + Skill install state (read-only). */
export function collectSetupStatus(): SetupTargetsStatus {
  const buildTarget = (target: SetupSingleTarget): TargetSetupFlags => {
    const mcpPath = mcpConfigPathFor(target);
    const mcpInstalled =
      target === "codex"
        ? codexTomlHasSessionHubMcp(mcpPath)
        : jsonHasSessionHubMcp(mcpPath);
    const skills = collectSkills(target);
    const skillPath =
      skills[0]?.path ?? path.join(skillDirFor(target, "session-hub"), "SKILL.md");
    return {
      mcpInstalled,
      mcpPath,
      skillInstalled: skills.some((s) => s.installed),
      skillPath,
      skills,
    };
  };

  return {
    cursor: buildTarget("cursor"),
    claude: buildTarget("claude"),
    codex: buildTarget("codex"),
  };
}
