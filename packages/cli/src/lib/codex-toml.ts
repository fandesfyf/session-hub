import path from "node:path";

/** Minimal TOML section merge without extra dependencies. */

export function codexConfigTomlPath(home: string): string {
  return path.join(home, ".codex", "config.toml");
}

export type McpTomlLaunch = { command: string; args: string[] };

export function sessionHubMcpTomlBlock(
  launch: McpTomlLaunch,
  dbPath?: string,
): string {
  const esc = (s: string): string => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const argsToml = launch.args.map((a) => `"${esc(a)}"`).join(", ");
  const lines = [
    "[mcp_servers.session-hub]",
    `command = "${esc(launch.command)}"`,
    `args = [${argsToml}]`,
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

interface ParsedTomlDocument {
  preamble: string[];
  sections: TomlSection[];
}

function parseTomlDocument(content: string): ParsedTomlDocument {
  const preamble: string[] = [];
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
    } else {
      preamble.push(line);
    }
  }
  if (current) {
    sections.push(current);
  }
  return { preamble, sections };
}

const SESSION_HUB_SECTIONS = new Set([
  "mcp_servers.session-hub",
  "mcp_servers.session-hub.env",
]);

export function mergeCodexConfigToml(
  existing: string,
  launch: McpTomlLaunch,
  dbPath?: string,
): { text: string; changed: boolean } {
  const block = sessionHubMcpTomlBlock(launch, dbPath);
  if (!existing.trim()) {
    return { text: `${block}\n`, changed: true };
  }

  const { preamble, sections } = parseTomlDocument(existing);
  const kept = sections.filter((s) => !SESSION_HUB_SECTIONS.has(s.header));
  const prefixParts: string[] = [];
  if (preamble.length > 0) {
    prefixParts.push(preamble.join("\n").trimEnd());
  }
  const sectionText = kept
    .map((s) => `[${s.header}]\n${s.lines.join("\n")}`.trimEnd())
    .filter(Boolean)
    .join("\n\n");
  if (sectionText) {
    prefixParts.push(sectionText);
  }
  const prefix = prefixParts.filter(Boolean).join("\n\n");

  const next = prefix ? `${prefix}\n\n${block}\n` : `${block}\n`;
  return { text: next, changed: next.trimEnd() !== existing.trimEnd() };
}

/** Remove Session Hub MCP sections from an existing Codex config.toml. */
export function removeSessionHubFromCodexToml(existing: string): {
  text: string;
  changed: boolean;
} {
  if (!existing.trim()) {
    return { text: "", changed: false };
  }
  const { preamble, sections } = parseTomlDocument(existing);
  const kept = sections.filter((s) => !SESSION_HUB_SECTIONS.has(s.header));
  if (kept.length === sections.length) {
    return { text: existing, changed: false };
  }
  const prefixParts: string[] = [];
  if (preamble.length > 0) {
    prefixParts.push(preamble.join("\n").trimEnd());
  }
  const sectionText = kept
    .map((s) => `[${s.header}]\n${s.lines.join("\n")}`.trimEnd())
    .filter(Boolean)
    .join("\n\n");
  if (sectionText) {
    prefixParts.push(sectionText);
  }
  const next = prefixParts.filter(Boolean).join("\n\n");
  const text = next ? `${next}\n` : "";
  return { text, changed: text.trimEnd() !== existing.trimEnd() };
}