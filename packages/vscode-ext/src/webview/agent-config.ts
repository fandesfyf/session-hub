import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const AGENT_PROVIDER_IDS = [
  "cursor",
  "claude",
  "codex",
  "antigravity",
  "grok",
] as const;

export type AgentProviderId = (typeof AGENT_PROVIDER_IDS)[number];
export type AgentConfigScope = "global" | "workspace";

export interface AgentSkillEntry {
  provider: AgentProviderId;
  scope: AgentConfigScope;
  name: string;
  path: string;
  description?: string;
}

export interface AgentRuleEntry {
  provider: AgentProviderId;
  scope: AgentConfigScope;
  name: string;
  path: string;
  preview?: string;
}

export interface AgentMcpEntry {
  provider: AgentProviderId;
  scope: AgentConfigScope;
  name: string;
  configPath: string;
  transport: "stdio" | "http" | "unknown";
  command?: string;
  url?: string;
  envKeys?: string[];
  enabled?: boolean;
}

export interface AgentsScanPayload {
  skills: AgentSkillEntry[];
  rules: AgentRuleEntry[];
  mcp: AgentMcpEntry[];
  scannedAt: string;
  workspaceFolders: string[];
  scanError?: string;
}

export function collectAgentOpenPaths(payload: AgentsScanPayload): Set<string> {
  const out = new Set<string>();
  for (const s of payload.skills) out.add(path.resolve(s.path));
  for (const r of payload.rules) out.add(path.resolve(r.path));
  for (const m of payload.mcp) out.add(path.resolve(m.configPath));
  return out;
}

export function isPathUnderRoots(filePath: string, roots: string[]): boolean {
  const resolved = path.resolve(filePath);
  for (const root of roots) {
    const r = path.resolve(root);
    if (resolved === r || resolved.startsWith(r + path.sep)) {
      return true;
    }
  }
  return false;
}

export function sanitizeMcpUrl(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const u = new URL(trimmed);
    return `${u.origin}${u.pathname}`;
  } catch {
    return trimmed.split("?")[0]?.split("#")[0];
  }
}

function fileExists(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function dirExists(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readText(p: string): string | undefined {
  try {
    return fs.readFileSync(p, "utf8");
  } catch {
    return undefined;
  }
}

function envKeyNames(env: unknown): string[] | undefined {
  if (!env || typeof env !== "object") return undefined;
  return Object.keys(env as Record<string, unknown>).sort();
}

function parseSkillFrontmatter(text: string): { name?: string; description?: string } {
  const m = text.match(/^---\s*\n([\s\S]*?)\n---/);
  if (!m?.[1]) return {};
  const block = m[1];
  const name = block.match(/^name:\s*(.+)$/m)?.[1]?.trim();
  const description = block.match(/^description:\s*>?-?\s*(.+)$/m)?.[1]?.trim();
  return { name, description };
}

function skillMetaFromFile(filePath: string): { name: string; description?: string } {
  const text = readText(filePath) ?? "";
  const fm = parseSkillFrontmatter(text);
  const folder = path.basename(path.dirname(filePath));
  const name = fm.name || folder;
  let description = fm.description;
  if (!description) {
    for (const line of text.split("\n")) {
      const h = line.match(/^#\s+(.+)/);
      if (h?.[1]) {
        description = h[1].trim();
        break;
      }
    }
  }
  return { name, description };
}

function rulePreview(text: string): string | undefined {
  for (const line of text.split("\n")) {
    if (line.trim().startsWith("---")) continue;
    const h = line.match(/^#\s+(.+)/);
    if (h?.[1]) return h[1].trim();
    if (line.trim()) return line.trim().slice(0, 120);
  }
  return undefined;
}

const SKILL_WALK_SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "cache",
  ".cache",
]);

function walkSkillMd(root: string, out: string[], maxFiles = 8000): void {
  if (!dirExists(root)) return;
  const stack = [root];
  while (stack.length > 0) {
    if (out.length >= maxFiles) return;
    const dir = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (out.length >= maxFiles) return;
      if (ent.isDirectory() && SKILL_WALK_SKIP_DIRS.has(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        stack.push(full);
      } else if (ent.isFile() && ent.name === "SKILL.md") {
        out.push(full);
      }
    }
  }
}

function listRuleFiles(dir: string): string[] {
  if (!dirExists(dir)) return [];
  const out: string[] = [];
  try {
    for (const name of fs.readdirSync(dir)) {
      if (/\.(md|mdc)$/i.test(name)) {
        out.push(path.join(dir, name));
      }
    }
  } catch {
    return [];
  }
  return out;
}

function pushRule(
  rules: AgentRuleEntry[],
  provider: AgentProviderId,
  scope: AgentConfigScope,
  filePath: string,
): void {
  if (!fileExists(filePath)) return;
  const base = path.basename(filePath);
  const name = base.replace(/\.(md|mdc)$/i, "");
  const preview = rulePreview(readText(filePath) ?? "");
  rules.push({ provider, scope, name, path: filePath, preview });
}

function pushSkill(
  skills: AgentSkillEntry[],
  provider: AgentProviderId,
  scope: AgentConfigScope,
  filePath: string,
): void {
  if (!fileExists(filePath)) return;
  const meta = skillMetaFromFile(filePath);
  skills.push({
    provider,
    scope,
    name: meta.name,
    path: filePath,
    description: meta.description,
  });
}

function parseMcpJsonFile(
  filePath: string,
  provider: AgentProviderId,
  scope: AgentConfigScope,
  mcp: AgentMcpEntry[],
): void {
  const text = readText(filePath);
  if (!text) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return;
  }
  if (!parsed || typeof parsed !== "object") return;
  const record = parsed as Record<string, unknown>;
  const servers =
    (record.mcpServers as Record<string, unknown> | undefined) ??
    (record.mcp_servers as Record<string, unknown> | undefined);
  if (!servers || typeof servers !== "object") return;

  for (const [name, raw] of Object.entries(servers)) {
    if (!raw || typeof raw !== "object") continue;
    const srv = raw as Record<string, unknown>;
    if (srv.disabled === true) {
      mcp.push({
        provider,
        scope,
        name,
        configPath: filePath,
        transport: "unknown",
        enabled: false,
      });
      continue;
    }
    const urlRaw = typeof srv.url === "string" ? srv.url : undefined;
    const command =
      typeof srv.command === "string"
        ? srv.command
        : Array.isArray(srv.command)
          ? srv.command.map(String).join(" ")
          : undefined;
    const transport: AgentMcpEntry["transport"] = urlRaw
      ? "http"
      : command
        ? "stdio"
        : "unknown";
    mcp.push({
      provider,
      scope,
      name,
      configPath: filePath,
      transport,
      command,
      url: urlRaw ? sanitizeMcpUrl(urlRaw) : undefined,
      envKeys: envKeyNames(srv.env),
      enabled: true,
    });
  }
}

function parseCodexMcpToml(
  filePath: string,
  scope: AgentConfigScope,
  mcp: AgentMcpEntry[],
): void {
  const text = readText(filePath);
  if (!text) return;
  const lines = text.split("\n");
  let current: string | undefined;
  let command: string | undefined;
  let url: string | undefined;
  const flush = () => {
    if (!current) return;
    const transport: AgentMcpEntry["transport"] = url ? "http" : command ? "stdio" : "unknown";
    mcp.push({
      provider: "codex",
      scope,
      name: current,
      configPath: filePath,
      transport,
      command,
      url: url ? sanitizeMcpUrl(url) : undefined,
      enabled: true,
    });
    current = undefined;
    command = undefined;
    url = undefined;
  };
  for (const line of lines) {
    const sec = line.match(/^\[mcp_servers\.([^\]]+)\]\s*$/);
    if (sec?.[1]) {
      flush();
      current = sec[1].trim();
      continue;
    }
    if (!current) continue;
    const cmd = line.match(/^\s*command\s*=\s*"([^"]*)"\s*$/);
    if (cmd) {
      command = cmd[1];
      continue;
    }
    const urlMatch = line.match(/^\s*url\s*=\s*"([^"]*)"\s*$/);
    if (urlMatch) {
      url = urlMatch[1];
    }
  }
  flush();
}

function scanProviderCursorGlobal(
  home: string,
  skills: AgentSkillEntry[],
  rules: AgentRuleEntry[],
  mcp: AgentMcpEntry[],
): void {
  for (const f of listRuleFiles(path.join(home, ".cursor", "rules"))) {
    pushRule(rules, "cursor", "global", f);
  }
  const gCursorrules = path.join(home, ".cursorrules");
  if (fileExists(gCursorrules)) {
    pushRule(rules, "cursor", "global", gCursorrules);
  }
  const gSkills: string[] = [];
  walkSkillMd(path.join(home, ".cursor", "skills"), gSkills);
  for (const f of gSkills) pushSkill(skills, "cursor", "global", f);
  parseMcpJsonFile(path.join(home, ".cursor", "mcp.json"), "cursor", "global", mcp);
}

function scanProviderCursorWorkspace(
  ws: string,
  skills: AgentSkillEntry[],
  rules: AgentRuleEntry[],
  mcp: AgentMcpEntry[],
): void {
  for (const f of listRuleFiles(path.join(ws, ".cursor", "rules"))) {
    pushRule(rules, "cursor", "workspace", f);
  }
  const wsCursorrules = path.join(ws, ".cursorrules");
  if (fileExists(wsCursorrules)) {
    pushRule(rules, "cursor", "workspace", wsCursorrules);
  }
  const wSkills: string[] = [];
  walkSkillMd(path.join(ws, ".cursor", "skills"), wSkills);
  for (const f of wSkills) pushSkill(skills, "cursor", "workspace", f);
  parseMcpJsonFile(path.join(ws, ".cursor", "mcp.json"), "cursor", "workspace", mcp);
}

function scanProviderClaudeGlobal(
  home: string,
  skills: AgentSkillEntry[],
  rules: AgentRuleEntry[],
  mcp: AgentMcpEntry[],
): void {
  pushRule(rules, "claude", "global", path.join(home, ".claude", "CLAUDE.md"));
  for (const f of listRuleFiles(path.join(home, ".claude", "rules"))) {
    pushRule(rules, "claude", "global", f);
  }
  const gSkills: string[] = [];
  walkSkillMd(path.join(home, ".claude", "skills"), gSkills);
  for (const f of gSkills) pushSkill(skills, "claude", "global", f);
  parseMcpJsonFile(
    path.join(home, ".config", "Claude", "claude_desktop_config.json"),
    "claude",
    "global",
    mcp,
  );
  parseMcpJsonFile(path.join(home, ".claude", "settings.json"), "claude", "global", mcp);
  parseMcpJsonFile(path.join(home, ".claude.json"), "claude", "global", mcp);
}

function scanProviderClaudeWorkspace(
  ws: string,
  skills: AgentSkillEntry[],
  rules: AgentRuleEntry[],
): void {
  pushRule(rules, "claude", "workspace", path.join(ws, "CLAUDE.md"));
  for (const f of listRuleFiles(path.join(ws, ".claude", "rules"))) {
    pushRule(rules, "claude", "workspace", f);
  }
  const wSkills: string[] = [];
  walkSkillMd(path.join(ws, ".claude", "skills"), wSkills);
  for (const f of wSkills) pushSkill(skills, "claude", "workspace", f);
}

function scanProviderCodexGlobal(
  home: string,
  skills: AgentSkillEntry[],
  rules: AgentRuleEntry[],
  mcp: AgentMcpEntry[],
): void {
  pushRule(rules, "codex", "global", path.join(home, ".codex", "AGENTS.md"));
  for (const f of listRuleFiles(path.join(home, ".codex", "rules"))) {
    pushRule(rules, "codex", "global", f);
  }
  const gSkills: string[] = [];
  walkSkillMd(path.join(home, ".codex", "skills"), gSkills);
  for (const f of gSkills) pushSkill(skills, "codex", "global", f);
  parseCodexMcpToml(path.join(home, ".codex", "config.toml"), "global", mcp);
}

function scanProviderCodexWorkspace(ws: string, skills: AgentSkillEntry[], rules: AgentRuleEntry[]): void {
  pushRule(rules, "codex", "workspace", path.join(ws, "AGENTS.md"));
  const wSkills: string[] = [];
  walkSkillMd(path.join(ws, ".codex", "skills"), wSkills);
  for (const f of wSkills) pushSkill(skills, "codex", "workspace", f);
}

function scanProviderAntigravity(
  home: string,
  skills: AgentSkillEntry[],
  rules: AgentRuleEntry[],
  mcp: AgentMcpEntry[],
): void {
  pushRule(rules, "antigravity", "global", path.join(home, ".gemini", "AGENTS.md"));
  pushRule(rules, "antigravity", "global", path.join(home, ".gemini", "GEMINI.md"));
  for (const f of listRuleFiles(path.join(home, ".gemini", "rules"))) {
    pushRule(rules, "antigravity", "global", f);
  }
  const gSkills: string[] = [];
  walkSkillMd(path.join(home, ".gemini", "skills"), gSkills);
  for (const f of gSkills) pushSkill(skills, "antigravity", "global", f);
  parseMcpJsonFile(path.join(home, ".gemini", "settings.json"), "antigravity", "global", mcp);
}

function scanProviderGrok(
  home: string,
  skills: AgentSkillEntry[],
  rules: AgentRuleEntry[],
  mcp: AgentMcpEntry[],
): void {
  const root = path.join(home, ".grok");
  if (!dirExists(root)) return;
  for (const f of listRuleFiles(path.join(root, "rules"))) {
    pushRule(rules, "grok", "global", f);
  }
  pushRule(rules, "grok", "global", path.join(root, "AGENTS.md"));
  const gSkills: string[] = [];
  walkSkillMd(path.join(root, "skills"), gSkills);
  for (const f of gSkills) pushSkill(skills, "grok", "global", f);
  parseMcpJsonFile(path.join(root, "mcp.json"), "grok", "global", mcp);
  parseMcpJsonFile(path.join(root, "settings.json"), "grok", "global", mcp);
}

export function scanAgentConfigs(options?: {
  homeDir?: string;
  workspaceFolders?: string[];
}): AgentsScanPayload {
  const home = options?.homeDir ?? os.homedir();
  const workspaces = [...new Set((options?.workspaceFolders ?? []).filter(Boolean))];
  const skills: AgentSkillEntry[] = [];
  const rules: AgentRuleEntry[] = [];
  const mcp: AgentMcpEntry[] = [];

  scanProviderCursorGlobal(home, skills, rules, mcp);
  scanProviderClaudeGlobal(home, skills, rules, mcp);
  scanProviderCodexGlobal(home, skills, rules, mcp);
  for (const ws of workspaces) {
    scanProviderCursorWorkspace(ws, skills, rules, mcp);
    scanProviderClaudeWorkspace(ws, skills, rules);
    scanProviderCodexWorkspace(ws, skills, rules);
  }
  scanProviderAntigravity(home, skills, rules, mcp);
  scanProviderGrok(home, skills, rules, mcp);

  const sortByName = <T extends { provider: string; name: string }>(a: T, b: T) =>
    a.provider.localeCompare(b.provider) || a.name.localeCompare(b.name);

  skills.sort(sortByName);
  rules.sort(sortByName);
  mcp.sort(sortByName);

  return {
    skills,
    rules,
    mcp,
    scannedAt: new Date().toISOString(),
    workspaceFolders: workspaces,
  };
}