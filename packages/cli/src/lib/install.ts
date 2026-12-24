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

export function resolveMcpServerEntry(): string {
  const root = repoRootFromModule();
  return path.join(root, "packages/mcp-server/dist/index.js");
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
  const entry = resolveMcpServerEntry();
  const block: Record<string, unknown> = {
    command: "node",
    args: [entry],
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
  const entry = resolveMcpServerEntry();
  const dbPath = process.env.SESSION_HUB_DB_PATH;
  const existing = fs.existsSync(filePath)
    ? fs.readFileSync(filePath, "utf8")
    : "";
  const { text, changed } = mergeCodexConfigToml(
    existing,
    entry,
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
                resolveMcpServerEntry(),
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

function skillSourcePath(): string {
  return path.join(repoRootFromModule(), "skills/session-hub/SKILL.md");
}

function skillDestFor(target: Exclude<InstallTarget, "all">): string {
  const home = os.homedir();
  switch (target) {
    case "cursor":
      return path.join(home, ".cursor", "skills", "session-hub", "SKILL.md");
    case "claude":
      return path.join(home, ".claude", "skills", "session-hub", "SKILL.md");
    case "codex":
      return path.join(home, ".codex", "skills", "session-hub", "SKILL.md");
  }
}

export function installSkill(
  target: InstallTarget,
  dryRun: boolean,
): Array<{ target: string; dest: string; copied: boolean }> {
  const src = skillSourcePath();
  if (!fs.existsSync(src)) {
    throw new Error(`Skill source missing: ${src}`);
  }
  const targets =
    target === "all"
      ? (["cursor", "claude", "codex"] as const)
      : ([target] as const);
  const srcText = fs.readFileSync(src, "utf8");
  return targets.map((t) => {
    const dest = skillDestFor(t);
    let copied = false;
    if (!dryRun) {
      const existing = fs.existsSync(dest) ? fs.readFileSync(dest, "utf8") : "";
      if (existing !== srcText) {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
        copied = true;
      }
    }
    return { target: t, dest, copied };
  });
}