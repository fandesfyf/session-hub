/** Pure resume CLI strings — safe for VSIX bundle (no sqlite / fs discovery). */

import { platform as nodePlatform } from "node:os";

export function shellQuote(value: string): string {
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(value)) {
    return value;
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function buildCursorResumeCommand(rawId: string): string {
  const id = rawId.trim();
  if (!id) {
    return "# Missing Cursor session id";
  }
  return ["agent", "--resume", shellQuote(id)].join(" ");
}

/** cmd.exe style double-quoted path (spaces, `%`, embedded `"`). */
export function windowsCmdQuotePath(value: string): string {
  const escaped = value.replace(/%/g, "%%").replace(/"/g, '\\"');
  if (/^[A-Za-z0-9_./:\\-]+$/.test(value)) {
    return value;
  }
  return `"${escaped}"`;
}

/** Prefix `cd` when cwd is known to exist (caller validates disk). */
export function wrapResumeWithCd(
  resumeCommand: string,
  cwd?: string,
  platform: NodeJS.Platform = nodePlatform(),
): string {
  const dir = cwd?.trim();
  if (!dir || resumeCommand.startsWith("#")) {
    return resumeCommand;
  }
  if (platform === "win32") {
    return `cd /d ${windowsCmdQuotePath(dir)} && ${resumeCommand}`;
  }
  return `cd ${shellQuote(dir)} && ${resumeCommand}`;
}

export function buildCodexResumeCommand(rawId: string): string {
  return `codex resume ${rawId}`;
}

export function buildGrokResumeCommand(rawId: string): string {
  const id = rawId.trim();
  return ["grok", "--resume", shellQuote(id)].join(" ");
}

/** `agy --resume` / `--conversation` resume a saved conversation by brain id. */
export function buildAntigravityResumeCommand(rawId: string): string {
  const id = rawId.trim();
  if (!id) {
    return "# Missing Antigravity conversation id";
  }
  return `agy --resume ${shellQuote(id)}`;
}