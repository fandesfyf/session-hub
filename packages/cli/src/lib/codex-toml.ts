import path from "node:path";

/** Minimal TOML section merge without extra dependencies. */

export function codexConfigTomlPath(home: string): string {
  return path.join(home, ".codex", "config.toml");
}

export function sessionHubMcpTomlBlock(entry: string, dbPath?: string): string {
  const esc = (s: string): string => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const lines = [
    "[mcp_servers.session-hub]",
    'command = "node"',
    `args = ["${esc(entry)}"]`,
  ];
  if (dbPath && dbPath.length > 0) {
    lines.push(
      "",
      "[mcp_servers.session-hub.env]",
      `SESSION_HUB_DB_PATH = "${esc(dbPath)}"`,
    );
  }
  return lines.join("\n");
}

interface TomlSection {
  header: string;
  lines: string[];
}

function parseTomlSections(content: string): TomlSection[] {
  const sections: TomlSection[] = [];
  let current: TomlSection | null = null;
  for (const line of content.split("\n")) {
    const header = /^\[([^\]]+)\]\s*$/.exec(line.trim());
    if (header) {
      if (current) {
        sections.push(current);
      }
      current = { header: header[1]!, lines: [] };
      continue;
    }
    if (current) {
      current.lines.push(line);
    }
  }
  if (current) {
    sections.push(current);
  }
  return sections;
}

const SESSION_HUB_SECTIONS = new Set([
  "mcp_servers.session-hub",
  "mcp_servers.session-hub.env",
]);

export function mergeCodexConfigToml(
  existing: string,
  entry: string,
  dbPath?: string,
): { text: string; changed: boolean } {
  const block = sessionHubMcpTomlBlock(entry, dbPath);
  if (!existing.trim()) {
    return { text: `${block}\n`, changed: true };
  }

  const kept = parseTomlSections(existing).filter(
    (s) => !SESSION_HUB_SECTIONS.has(s.header),
  );
  const prefix = kept
    .map((s) => `[${s.header}]\n${s.lines.join("\n")}`.trimEnd())
    .filter(Boolean)
    .join("\n\n");

  const next = prefix ? `${prefix}\n\n${block}\n` : `${block}\n`;
  return { text: next, changed: next.trimEnd() !== existing.trimEnd() };
}