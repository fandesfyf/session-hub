import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { resolveDataDir } from "@session-hub/core";

import { codexConfigTomlPath, removeSessionHubFromCodexToml } from "./codex-toml.js";
import { stopDaemon, type StopDaemonResult } from "./daemon-stop.js";
import {
  listBundledSkillIds,
  parseInstallTarget,
  resolveClaudeDesktopMcpPath,
  type InstallTarget,
} from "./install.js";

export type { InstallTarget };
export { parseInstallTarget };

export interface UninstallMcpResult {
  target: string;
  config_path: string;
  changed: boolean;
}

export interface UninstallSkillResult {
  skill: string;
  target: string;
  path: string;
  removed: boolean;
}

export interface UninstallSummary {
  daemon: StopDaemonResult;
  mcp: UninstallMcpResult[];
  skills: UninstallSkillResult[];
  data_dir_purged: boolean;
  data_dir: string;
}

function cursorMcpPath(): string {
  return path.join(os.homedir(), ".cursor", "mcp.json");
}

function removeMcpJson(
  configPath: string,
  dryRun: boolean,
): { changed: boolean } {
  if (!fs.existsSync(configPath)) {
    return { changed: false };
  }
  const data = JSON.parse(fs.readFileSync(configPath, "utf8")) as Record<
    string,
    unknown
  >;
  const servers = data.mcpServers as Record<string, unknown> | undefined;
  if (!servers || servers["session-hub"] === undefined) {
    return { changed: false };
  }
  const nextServers = { ...servers };
  delete nextServers["session-hub"];
  const next = { ...data, mcpServers: nextServers };
  if (!dryRun) {
    fs.writeFileSync(configPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  }
  return { changed: true };
}

function skillInstallDir(
  target: Exclude<InstallTarget, "all">,
  skillId: string,
): string {
  const home = os.homedir();
  switch (target) {
    case "cursor":
      return path.join(home, ".cursor", "skills", skillId);
    case "claude":
      return path.join(home, ".claude", "skills", skillId);
    case "codex":
      return path.join(home, ".codex", "skills", skillId);
  }
}

function removeSkillDir(dir: string, dryRun: boolean): boolean {
  if (!fs.existsSync(dir)) {
    return false;
  }
  if (!dryRun) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return true;
}

export async function uninstallSessionHub(options: {
  target: InstallTarget;
  purgeData: boolean;
  dryRun: boolean;
}): Promise<UninstallSummary> {
  const daemon = await stopDaemon();
  const targets =
    options.target === "all"
      ? (["cursor", "claude", "codex"] as const)
      : ([options.target] as const);

  const mcp: UninstallMcpResult[] = [];
  for (const t of targets) {
    if (t === "codex") {
      const config_path = codexConfigTomlPath(os.homedir());
      const existing = fs.existsSync(config_path)
        ? fs.readFileSync(config_path, "utf8")
        : "";
      const { text, changed } = removeSessionHubFromCodexToml(existing);
      if (changed && !options.dryRun) {
        if (text.trim()) {
          fs.writeFileSync(config_path, text, "utf8");
        } else if (fs.existsSync(config_path)) {
          fs.unlinkSync(config_path);
        }
      }
      mcp.push({ target: t, config_path, changed });
      continue;
    }
    const config_path =
      t === "cursor" ? cursorMcpPath() : resolveClaudeDesktopMcpPath();
    const { changed } = removeMcpJson(config_path, options.dryRun);
    mcp.push({ target: t, config_path, changed });
  }

  const skillIds = listBundledSkillIds();
  const skills: UninstallSkillResult[] = [];
  for (const skillId of skillIds) {
    for (const t of targets) {
      const dir = skillInstallDir(t, skillId);
      const removed = removeSkillDir(dir, options.dryRun);
      skills.push({ skill: skillId, target: t, path: dir, removed });
    }
  }

  const data_dir = resolveDataDir();
  let data_dir_purged = false;
  if (options.purgeData && !options.dryRun) {
    if (fs.existsSync(data_dir)) {
      fs.rmSync(data_dir, { recursive: true, force: true });
      data_dir_purged = true;
    }
  }

  return {
    daemon,
    mcp,
    skills,
    data_dir_purged,
    data_dir,
  };
}