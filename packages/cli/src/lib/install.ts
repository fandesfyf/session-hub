import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  codexConfigTomlPath,
  mergeCodexConfigToml,
  sessionHubMcpTomlBlock,
} from "./codex-toml.js";

export type InstallTarget = "cursor" | "claude" | "codex" | "all";

const INSTALL_TARGETS: readonly InstallTarget[] = [
  "cursor",
  "claude",
  "codex",
  "all",
];

export function parseInstallTarget(raw: string): InstallTarget {
  if ((INSTALL_TARGETS as readonly string[]).includes(raw)) {
    return raw as InstallTarget;
  }
  throw new Error(
    `Invalid --target "${raw}". Valid targets: ${INSTALL_TARGETS.join(", ")}`,
  );
}

export type McpServerLaunch = { command: string; args: string[] };

export interface InstallMcpResult {
  target: string;
  config_path: string;
  changed: boolean;
  preview?: Record<string, unknown> | undefined;
  preview_toml?: string | undefined;
}

function repoRootFromModule(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "../../../..");
}

export function resolveMcpServerLaunch(): McpServerLaunch {
  const root = repoRootFromModule();
  const monorepoEntry = path.join(root, "packages/mcp-server/dist/index.js");
  if (fs.existsSync(monorepoEntry)) {
    return { command: "node", args: [monorepoEntry] };
  }
  try {
    const req = createRequire(import.meta.url);
    const pkgJson = req.resolve("@session-hub/mcp-server/package.json");
    const entry = path.join(path.dirname(pkgJson), "dist/index.js");
    if (fs.existsSync(entry)) {
      return { command: "node", args: [entry] };
    }
  } catch {
    /* published npm path unavailable */
  }
  return { command: "npx", args: ["-y", "@session-hub/mcp-server"] };
}

/** Node entry path when installed from source or npm; else package name for npx. */
export function resolveMcpServerEntry(): string {
  const launch = resolveMcpServerLaunch();
  if (launch.command === "node" && launch.args[0]) {
    return launch.args[0];
  }
  return "@session-hub/mcp-server";
}

export function resolveClaudeDesktopMcpPath(): string {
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

function mcpServerBlock(): Record<string, unknown> {
  const launch = resolveMcpServerLaunch();
  const block: Record<string, unknown> = {
    command: launch.command,
    args: launch.args,
  };
  const env: Record<string, string> = {};
  if (process.env.SESSION_HUB_DB_PATH) {
    env.SESSION_HUB_DB_PATH = process.env.SESSION_HUB_DB_PATH;
  }
  if (process.env.SESSION_HUB_DATA_DIR) {
    env.SESSION_HUB_DATA_DIR = process.env.SESSION_HUB_DATA_DIR;
  }
  if (Object.keys(env).length > 0) {
    block.env = env;
  }
  return block;
}

function cursorMcpPath(): string {
  return path.join(os.homedir(), ".cursor", "mcp.json");
}

function claudeMcpPath(): string {
  return resolveClaudeDesktopMcpPath();
}

function codexMcpConfigPath(): string {
  return codexConfigTomlPath(os.homedir());
}

function mergeCodexToml(
  filePath: string,
  dryRun: boolean,
): { changed: boolean; preview_toml: string } {
  const launch = resolveMcpServerLaunch();
  const dbPath = process.env.SESSION_HUB_DB_PATH;
  const existing = fs.existsSync(filePath)
    ? fs.readFileSync(filePath, "utf8")
    : "";
  const { text, changed } = mergeCodexConfigToml(
    existing,
    launch,
    dbPath && dbPath.length > 0 ? dbPath : undefined,
  );
  if (changed && !dryRun) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, text, "utf8");
  }
  return { changed, preview_toml: text };
}

export function mergeMcpJson(
  filePath: string,
  dryRun: boolean,
): { changed: boolean; preview: Record<string, unknown> } {
  let data: Record<string, unknown> = {};
  if (fs.existsSync(filePath)) {
    data = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<
      string,
      unknown
    >;
  }
  const servers =
    (data.mcpServers as Record<string, unknown> | undefined) ?? {};
  const next = {
    ...data,
    mcpServers: {
      ...servers,
      "session-hub": mcpServerBlock(),
    },
  };
  const changed =
    JSON.stringify(servers["session-hub"]) !==
    JSON.stringify(next.mcpServers["session-hub"]);
  if (changed && !dryRun) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  }
  return { changed, preview: next };
}

export function installMcp(
  target: InstallTarget,
  dryRun: boolean,
): InstallMcpResult[] {
  const targets =
    target === "all"
      ? (["cursor", "claude", "codex"] as const)
      : ([target] as const);
  const out: InstallMcpResult[] = [];
  for (const t of targets) {
    if (t === "codex") {
      const config_path = codexMcpConfigPath();
      const { changed, preview_toml } = mergeCodexToml(config_path, dryRun);
      out.push({
        target: t,
        config_path,
        changed,
        preview_toml: dryRun ? preview_toml : undefined,
        preview: dryRun
          ? {
              toml: preview_toml,
              block: sessionHubMcpTomlBlock(
                resolveMcpServerLaunch(),
                process.env.SESSION_HUB_DB_PATH,
              ),
            }
          : undefined,
      });
      continue;
    }
    const config_path = t === "cursor" ? cursorMcpPath() : claudeMcpPath();
    const { changed, preview } = mergeMcpJson(config_path, dryRun);
    out.push({
      target: t,
      config_path,
      changed,
      preview: dryRun ? preview : undefined,
    });
  }
  return out;
}

function bundledSkillsRoot(): string {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), "../../assets/skills");
}

/** Skill directory names shipped under packages/cli/assets/skills/. */
export function listBundledSkillIds(): string[] {
  const bundledRoot = bundledSkillsRoot();
  if (fs.existsSync(bundledRoot)) {
    return fs
      .readdirSync(bundledRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(bundledRoot, d.name, "SKILL.md")))
      .map((d) => d.name)
      .sort();
  }
  const repoSkills = path.join(repoRootFromModule(), "skills");
  if (!fs.existsSync(repoSkills)) {
    return ["session-hub"];
  }
  return fs
    .readdirSync(repoSkills, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(repoSkills, d.name, "SKILL.md")))
    .map((d) => d.name)
    .sort();
}

export function skillSourcePath(skillId = "session-hub"): string {
  const bundled = path.join(bundledSkillsRoot(), skillId, "SKILL.md");
  if (fs.existsSync(bundled)) {
    return bundled;
  }
  return path.join(repoRootFromModule(), "skills", skillId, "SKILL.md");
}

function skillDestFor(
  target: Exclude<InstallTarget, "all">,
  skillId: string,
): string {
  const home = os.homedir();
  switch (target) {
    case "cursor":
      return path.join(home, ".cursor", "skills", skillId, "SKILL.md");
    case "claude":
      return path.join(home, ".claude", "skills", skillId, "SKILL.md");
    case "codex":
      return path.join(home, ".codex", "skills", skillId, "SKILL.md");
  }
}

export function installSkill(
  target: InstallTarget,
  dryRun: boolean,
  onlySkill?: string,
): Array<{ skill: string; target: string; dest: string; copied: boolean }> {
  const allSkillIds = listBundledSkillIds();
  const skillIds = onlySkill
    ? allSkillIds.filter((id) => id === onlySkill)
    : allSkillIds;
  if (onlySkill && skillIds.length === 0) {
    throw new Error(
      `Unknown skill "${onlySkill}". Available: ${allSkillIds.join(", ")}`,
    );
  }
  const targets =
    target === "all"
      ? (["cursor", "claude", "codex"] as const)
      : ([target] as const);
  const out: Array<{ skill: string; target: string; dest: string; copied: boolean }> = [];
  for (const skillId of skillIds) {
    const src = skillSourcePath(skillId);
    if (!fs.existsSync(src)) {
      throw new Error(`Skill source missing: ${src}`);
    }
    const srcText = fs.readFileSync(src, "utf8");
    for (const t of targets) {
      const dest = skillDestFor(t, skillId);
      let copied = false;
      if (!dryRun) {
        const existing = fs.existsSync(dest) ? fs.readFileSync(dest, "utf8") : "";
        if (existing !== srcText) {
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.copyFileSync(src, dest);
          copied = true;
        }
      }
      out.push({ skill: skillId, target: t, dest, copied });
    }
  }
  return out;
}