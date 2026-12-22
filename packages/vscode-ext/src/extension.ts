import * as vscode from "vscode";
import { SESSION_HUB_CORE_VERSION } from "@session-hub/core";

/** Wave 3: daemon client + webview; T0 registers a version command only. */
export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("session-hub.showVersion", () => {
      void vscode.window.showInformationMessage(
        `session-hub ext 0.0.0 · core ${SESSION_HUB_CORE_VERSION}`,
      );
    }),
  );
}

export function deactivate(): void {
  /* noop */
}