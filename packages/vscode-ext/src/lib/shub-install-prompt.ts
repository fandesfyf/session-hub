import * as vscode from "vscode";
import type { VersionTriple } from "@session-hub/core";

const DISMISS_KEY = "sessionHub.dismissShubInstallPrompt";

export function installShubCommand(version?: string): string {
  const clean = version?.trim();
  const suffix = clean && /^\d+\.\d+\.\d+/.test(clean) ? `@${clean}` : "";
  return `npm install -g @session-hub/cli${suffix} @session-hub/mcp-server${suffix}`;
}

export function isShubMissingError(err: unknown): boolean {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code?: unknown }).code)
      : "";
  if (code === "ENOENT") {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /ENOENT|spawn .*shub|shub.*not found|not recognized as an internal/i.test(
    msg,
  );
}

function runInstallInTerminal(version: string): void {
  const term = vscode.window.createTerminal("Session Hub Setup");
  term.show(true);
  // Explicit user click authorizes executing the exact pinned npm install command.
  term.sendText(installShubCommand(version), true);
}

let promptedMissingThisSession = false;
let promptedMismatchThisSession = false;

export async function promptInstallShubInTerminal(
  context: vscode.ExtensionContext,
  extensionVersion: string,
): Promise<void> {
  if (promptedMissingThisSession || context.globalState.get<boolean>(DISMISS_KEY)) {
    return;
  }
  promptedMissingThisSession = true;
  const isZh = (vscode.env.language ?? "").toLowerCase().startsWith("zh");
  const message = isZh
    ? `未找到 shub CLI。是否自动安装发行版 v${extensionVersion}（@session-hub/cli 与 @session-hub/mcp-server）？`
    : `shub CLI not found. Install matching release v${extensionVersion} (@session-hub/cli & @session-hub/mcp-server) now?`;
  const installBtn = isZh ? "自动安装发行版" : "Install release";
  const settingsBtn = isZh ? "设置 shubPath" : "Configure shubPath";
  const dismissBtn = isZh ? "不再提示" : "Don't ask again";

  const choice = await vscode.window.showWarningMessage(
    message,
    installBtn,
    settingsBtn,
    dismissBtn,
  );
  if (choice === installBtn) {
    runInstallInTerminal(extensionVersion);
  } else if (choice === settingsBtn) {
    await vscode.commands.executeCommand(
      "workbench.action.openSettings",
      "sessionHub.shubPath",
    );
  } else if (choice === dismissBtn) {
    await context.globalState.update(DISMISS_KEY, true);
  }
}

export async function promptVersionMismatch(
  extension: VersionTriple,
  daemon: VersionTriple,
  onRestartDaemon: () => Promise<void>,
): Promise<void> {
  if (promptedMismatchThisSession) {
    return;
  }
  promptedMismatchThisSession = true;
  const isZh = (vscode.env.language ?? "").toLowerCase().startsWith("zh");
  const message = isZh
    ? `Session Hub 插件版本（${extension.version}）与守护进程版本（${daemon.version}）不一致。是否安装同步发行版 v${extension.version} 或重启守护进程？`
    : `Session Hub extension (${extension.version}) and daemon (${daemon.version}) versions differ. Install matching release v${extension.version} or restart the daemon?`;
  const updateBtn = isZh ? `安装 v${extension.version}` : `Install v${extension.version}`;
  const restartBtn = isZh ? "重启守护进程" : "Restart daemon";
  const ignoreBtn = isZh ? "忽略" : "Ignore";

  const choice = await vscode.window.showWarningMessage(
    message,
    updateBtn,
    restartBtn,
    ignoreBtn,
  );
  if (choice === updateBtn) {
    runInstallInTerminal(extension.version);
  } else if (choice === restartBtn) {
    await onRestartDaemon();
  }
}
