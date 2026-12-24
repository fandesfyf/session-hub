import type { SessionId } from "@session-hub/core";

import type { DaemonClient } from "../daemon-client.js";

export type RenamePromptFn = (
  currentTitle: string,
) => PromiseLike<string | undefined>;

export async function hostRenameSession(
  daemon: DaemonClient,
  sessionId: SessionId,
  currentTitle: string,
  promptForTitle: RenamePromptFn,
): Promise<boolean> {
  const next = await promptForTitle(currentTitle);
  if (next === undefined) {
    return false;
  }
  const trimmed = next.trim();
  if (!trimmed || trimmed === currentTitle.trim()) {
    return false;
  }
  await daemon.meta({
    session_id: sessionId,
    action: "rename",
    custom_title: trimmed,
  });
  return true;
}