import * as vscode from "vscode";

export const INSTALL_SHUB_CMD =
  "npm install -g @session-hub/cli @session-hub/mcp-server";
const DISMISS_KEY = "sessionHub.dismissShubInstallPrompt";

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

let promptedThisSession = false;

export async function promptInstallShubInTerminal(
  context: vscode.ExtensionContext,
): Promise<void> {
  if (promptedThisSession || context.globalState.get<boolean>(DISMISS_KEY)) {
    return;
  }
  promptedThisSession = true;
  const isZh = (vscode.env.language ?? "").toLowerCase().startsWith("zh");
  const message = isZh
    ? "未找到 shub CLI。请在终端中安装 @session-hub/cli 与 @session-hub/mcp-server 后重载窗口。"
    : "shub CLI not found. Install @session-hub/cli and @session-hub/mcp-server in a terminal, then reload the window.";
  const installBtn = isZh ? "在终端中准备安装命令" : "Open install command";
  const settingsBtn = isZh ? "设置 shubPath" : "Configure shubPath";
  const dismissBtn = isZh ? "不再提示" : "Don't ask again";

  const choice = await vscode.window.showWarningMessage(
    message,
    installBtn,
    settingsBtn,
    dismissBtn,
  );
  if (choice === installBtn) {
    const term = vscode.window.createTerminal("Session Hub Setup");
    term.show(true);
    // Pre-fill without pressing Enter so the user explicitly confirms execution.
    term.sendText(INSTALL_SHUB_CMD, false);
  } else if (choice === settingsBtn) {
    await vscode.commands.executeCommand(
      "workbench.action.openSettings",
      "sessionHub.shubPath",
    );
  } else if (choice === dismissBtn) {
    await context.globalState.update(DISMISS_KEY, true);
  }
}
