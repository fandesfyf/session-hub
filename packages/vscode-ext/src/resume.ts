import {
  getProviderAdapter,
  type ProviderId,
  type SessionId,
} from "@session-hub/core";

/** Build a terminal-friendly resume command from namespaced session_id. */
export function buildResumeCommandForSession(sessionId: SessionId): string {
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
  return adapter.buildResumeCommand({ rawId, provider });
}