import type { SessionId } from "@session-hub/core";

import * as vscode from "vscode";

import type { DaemonClient } from "../daemon-client.js";
import { buildResumeCommandForSession } from "../resume.js";

export async function hostResumeSession(
  sessionId: SessionId,
  copyOnly: boolean,
): Promise<void> {
  const cmd = buildResumeCommandForSession(sessionId);
  if (copyOnly) {
    await vscode.env.clipboard.writeText(cmd);
    void vscode.window.showInformationMessage("Resume command copied.");
    return;
  }
  const term = vscode.window.createTerminal({ name: `Resume ${sessionId}` });
  term.show();
  term.sendText(cmd);
}

export async function hostExportMarkdown(
  daemon: DaemonClient,
  sessionId: SessionId,
): Promise<void> {
  const res = await daemon.exportSessions({
    session_ids: [sessionId],
    format: "markdown",
  });
  const file = res.files[0];
  if (file) {
    const doc = await vscode.workspace.openTextDocument(file);
    await vscode.window.showTextDocument(doc);
  } else {
    void vscode.window.showWarningMessage("Export produced no files.");
  }
}

export { hostRenameSession, type RenamePromptFn } from "./host-rename.js";

export async function hostArchiveSession(
  daemon: DaemonClient,
  sessionId: SessionId,
): Promise<void> {
  const res = await daemon.archive({ action: "archive", session_id: sessionId });
  void vscode.window.showInformationMessage(
    res.archive_path ? `Archived to ${res.archive_path}` : "Session archived.",
  );
}