import fs from "node:fs";

import {
  buildAntigravityResumeCommand,
  buildCodexResumeCommand,
  buildCursorResumeCommand,
  buildGrokResumeCommand,
  getProviderAdapter,
  wrapResumeWithCd,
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

  let inner: string;
  switch (provider) {
    case "cursor":
      inner = buildCursorResumeCommand(rawId);
      break;
    case "codex":
      inner = buildCodexResumeCommand(rawId);
      break;
    case "grok":
      inner = buildGrokResumeCommand(rawId);
      break;
    case "claude":
      inner = `claude --resume ${shellQuote(rawId)}`;
      break;
    case "antigravity":
      inner = buildAntigravityResumeCommand(rawId);
      break;
    default:
      inner = adapter.buildResumeCommand({ rawId, provider });
  }
  return wrapResumeWithCd(inner, cwd, process.platform);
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