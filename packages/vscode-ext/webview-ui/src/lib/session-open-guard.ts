import type { SessionId } from "../types.js";

/** Drop stale session/detail or changes/detail when user switched sessions mid-flight. */
export function shouldApplySessionPayload(params: {
  messageSessionId: SessionId;
  messageRequestId?: string;
  activeSessionId: SessionId | null;
  openRequestId?: string;
}): boolean {
  if (!params.activeSessionId) {
    return false;
  }
  if (params.messageSessionId !== params.activeSessionId) {
    return false;
  }
  if (
    params.openRequestId &&
    params.messageRequestId &&
    params.messageRequestId !== params.openRequestId
  ) {
    return false;
  }
  return true;
}