import type { SessionId } from "@session-hub/core";

import * as vscode from "vscode";

import type { DaemonClient } from "../daemon-client.js";
import {
  buildResumeCommandForSession,
  resolveResumeTerminalCwd,
} from "../resume.js";

export async function hostResumeSession(
  sessionId: SessionId,
  copyOnly: boolean,
  options?: { cwd?: string | undefined },
): Promise<void> {
  const cwd = resolveResumeTerminalCwd(options?.cwd);
  const cmd = buildResumeCommandForSession({ sessionId, cwd });
  if (copyOnly) {
    await hostCopyText(cmd, "Resume 命令");
    return;
  }
  if (cmd.startsWith("#")) {
    await hostCopyText(cmd, "Resume 说明");
    void vscode.window.showWarningMessage(
      "当前 Provider 无可用 Resume CLI，已将说明复制到剪贴板。",
    );
    return;
  }
  const term = vscode.window.createTerminal({
    name: `Resume ${sessionId}`,
    ...(cwd ? { cwd: vscode.Uri.file(cwd) } : {}),
  });
  term.show();
  term.sendText(cmd, true);
}

export async function hostCopyText(
  text: string,
  label?: string,
): Promise<void> {
  await vscode.env.clipboard.writeText(text);
  if (label) {
    void vscode.window.showInformationMessage(`${label} 已复制到剪贴板`);
  }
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