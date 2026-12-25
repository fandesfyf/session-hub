/** Pure resume CLI strings — safe for VSIX bundle (no sqlite / fs discovery). */

export function shellQuote(value: string): string {
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(value)) {
    return value;
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function buildCursorResumeCommand(rawId: string, cwd?: string): string {
  const id = rawId.trim();
  if (!id) {
    return "# Missing Cursor session id";
  }
  const parts = ["agent", "--resume", shellQuote(id)];
  const ws = cwd?.trim();
  if (ws) {
    parts.push("--workspace", shellQuote(ws));
  }
  return parts.join(" ");
}

export function buildCodexResumeCommand(rawId: string): string {
  return `codex resume ${rawId}`;
}

export function buildGrokResumeCommand(rawId: string, cwd?: string): string {
  const id = rawId.trim();
  const parts = ["grok", "--resume", shellQuote(id)];
  const dir = cwd?.trim();
  if (dir) {
    parts.push("--cwd", shellQuote(dir));
  }
  return parts.join(" ");
}

/** `agy --resume` / `--conversation` resume a saved conversation by brain id. */
export function buildAntigravityResumeCommand(rawId: string): string {
  const id = rawId.trim();
  if (!id) {
    return "# Missing Antigravity conversation id";
  }
  return `agy --resume ${shellQuote(id)}`;
}