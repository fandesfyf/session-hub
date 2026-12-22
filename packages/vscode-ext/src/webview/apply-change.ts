import type { SessionId } from "@session-hub/core";

import * as vscode from "vscode";

import type { DaemonClient } from "../daemon-client.js";
import { DaemonError } from "../daemon-client.js";
import {
  confirmLabelForAction,
  extractDiffPreview,
  truncateDiffPreview,
  type ApplyPreviewAction,
} from "./apply-change-logic.js";

export type { ApplyPreviewAction };
export { confirmLabelForAction, extractDiffPreview } from "./apply-change-logic.js";

export async function runApplyWithConfirmation(
  daemon: DaemonClient,
  input: {
    sessionId: SessionId;
    turnIndex: number;
    filePath: string;
    action: ApplyPreviewAction;
  },
): Promise<{ ok: true; applied: boolean; filePath: string } | { ok: false; message: string }> {
  let diffPreview: string | undefined;
  let conflictMessage: string | undefined;

  try {
    const dry = await daemon.applyChange({
      session_id: input.sessionId,
      turn_index: input.turnIndex,
      file_path: input.filePath,
      action: input.action,
      dry_run: true,
    });
    diffPreview = dry.diff_preview;
    if (dry.conflict) {
      conflictMessage = dry.conflict_message ?? "File conflict detected.";
    }
  } catch (e) {
    if (e instanceof DaemonError && e.code === "not_implemented") {
      const changes = await daemon.getChanges({
        session_id: input.sessionId,
        file: input.filePath,
        format: "diff",
        max_chars: 500_000,
      });
      diffPreview = extractDiffPreview(changes, input.filePath);
    } else {
      throw e;
    }
  }

  if (conflictMessage) {
    return { ok: false, message: conflictMessage };
  }

  const label = confirmLabelForAction(input.action);
  const previewSnippet = truncateDiffPreview(diffPreview);

  const choice = await vscode.window.showWarningMessage(
    `${label} ${input.action} on ${input.filePath}?`,
    { modal: true, detail: previewSnippet },
    label,
  );
  if (choice !== label) {
    return { ok: false, message: "Cancelled by user." };
  }

  try {
    const result = await daemon.applyChange({
      session_id: input.sessionId,
      turn_index: input.turnIndex,
      file_path: input.filePath,
      action: input.action,
      dry_run: false,
    });
    if (result.conflict) {
      return {
        ok: false,
        message: result.conflict_message ?? "Conflict on apply.",
      };
    }
    return { ok: true, applied: result.applied, filePath: result.file_path };
  } catch (e) {
    if (e instanceof DaemonError && e.code === "not_implemented") {
      return {
        ok: false,
        message:
          "Daemon POST /apply is not available yet. Upgrade shub serve to a build that implements /apply.",
      };
    }
    throw e;
  }
}