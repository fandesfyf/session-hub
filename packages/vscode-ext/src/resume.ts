import fs from "node:fs";

import {
  buildAntigravityResumeCommand,
  buildCodexResumeCommand,
  buildCursorResumeCommand,
  buildGrokResumeCommand,
  getProviderAdapter,
  type ProviderId,
  type SessionId,
} from "@session-hub/core";

export type ResumeCommandOptions = {
  sessionId: SessionId;
  cwd?: string | undefined;
};

/** Build a terminal-friendly resume command from namespaced session_id. */
export function buildResumeCommandForSession(
  sessionIdOrOptions: SessionId | ResumeCommandOptions,
): string {
  const sessionId =
    typeof sessionIdOrOptions === "string"
      ? sessionIdOrOptions
      : sessionIdOrOptions.sessionId;
  const cwd =
    typeof sessionIdOrOptions === "string"
      ? undefined
      : sessionIdOrOptions.cwd;

  const colon = sessionId.indexOf(":");
  if (colon < 0) {
    return `# Unable to parse session id: ${sessionId}`;
  }
  const provider = sessionId.slice(0, colon) as ProviderId;
  const rawId = sessionId.slice(colon + 1);
  const adapter = getProviderAdapter(provider);
  if (!adapter) {
    return `# No resume CLI for provider ${provider}`;
  }

  switch (provider) {
    case "cursor":
      return buildCursorResumeCommand(rawId, cwd);
    case "codex":
      return buildCodexResumeCommand(rawId);
    case "grok":
      return buildGrokResumeCommand(rawId, cwd);
    case "claude":
      return `claude --resume ${shellQuote(rawId)}`;
    case "antigravity":
      return buildAntigravityResumeCommand(rawId);
    default:
      return adapter.buildResumeCommand({ rawId, provider });
  }
}

export function resolveResumeTerminalCwd(cwd: string | undefined): string | undefined {
  const trimmed = cwd?.trim();
  if (!trimmed) {
    return undefined;
  }
  try {
    return fs.existsSync(trimmed) ? trimmed : undefined;
  } catch {
    return undefined;
  }
}

function shellQuote(value: string): string {
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(value)) {
    return value;
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}