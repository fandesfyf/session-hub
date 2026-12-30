import { spawn } from "node:child_process";
import * as vscode from "vscode";
import type { VersionTriple } from "@session-hub/core";

const DISMISS_KEY = "sessionHub.dismissShubInstallPrompt";
const DISMISS_MCP_SKILL_KEY = "sessionHub.dismissMcpSkillInstallPrompt";

export function installShubArgs(version?: string): string[] {
  const clean = version?.trim();
  const suffix = clean && /^\d+\.\d+\.\d+/.test(clean) ? `@${clean}` : "";
  return [
    "install",
    "-g",
    `@session-hub/cli${suffix}`,
    `@session-hub/mcp-server${suffix}`,
  ];
}

export function installShubCommand(version?: string): string {
  return `npm ${installShubArgs(version).join(" ")}`;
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

function runNpm(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const cmd = process.platform === "win32" ? "npm.cmd" : "npm";
    const child = spawn(cmd, args, {
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    });
    let output = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      resolve({ code: 1, output: err.message });
    });
    child.on("close", (code) => {
      resolve({ code: code ?? 1, output: output.trim() });
    });
  });
}

function isZhLocale(): boolean {
  return (vscode.env.language ?? "").toLowerCase().startsWith("zh");
}

function showFailureOutput(title: string, output: string): void {
  const ch = vscode.window.createOutputChannel("Session Hub Setup");
  ch.appendLine(`=== ${title} ===`);
  ch.appendLine(output || "(no output)");
  ch.show(true);
}

export async function installShubWithProgress(
  version: string,
  onAfterInstall?: () => Promise<void>,
): Promise<boolean> {
  const isZh = isZhLocale();
  const clean = version.trim();
  const label = clean ? `v${clean}` : "";
  const ok = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: isZh
        ? `Session Hub：正在安装后台组件 ${label}`
        : `Session Hub: Installing backend ${label}`,
      cancellable: false,
    },
    async (progress) => {
      progress.report({
        message: isZh
          ? "正在下载 @session-hub/cli 与 mcp-server…"
          : "Downloading @session-hub/cli & mcp-server…",
        increment: 20,
      });
      const res = await runNpm(installShubArgs(version));
      if (res.code !== 0) {
        const viewBtn = isZh ? "查看日志" : "View Log";
        const msg = isZh
          ? `后台组件安装失败（退出码 ${res.code}）`
          : `Backend installation failed (exit ${res.code})`;
        void vscode.window.showErrorMessage(msg, viewBtn).then((choice) => {
          if (choice === viewBtn) {
            showFailureOutput(msg, res.output);
          }
        });
        return false;
      }
      if (onAfterInstall) {
        progress.report({
          message: isZh ? "正在启动后台服务…" : "Starting background service…",
          increment: 60,
        });
        try {
          await onAfterInstall();
        } catch {
          /* ignore restart error; user can reload or inspect status */
        }
      }
      progress.report({
        message: isZh ? "完成" : "Done",
        increment: 20,
      });
      return true;
    },
  );
  if (ok) {
    void vscode.window.showInformationMessage(
      isZh
        ? `Session Hub 后台组件 ${label} 已安装并启动`
        : `Session Hub backend ${label} installed and started`,
    );
  }
  return ok;
}

export async function uninstallShubWithProgress(
  onBeforeUninstall?: () => Promise<void>,
): Promise<boolean> {
  const isZh = isZhLocale();
  const ok = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: isZh
        ? "Session Hub：正在卸载后台组件"
        : "Session Hub: Uninstalling backend",
      cancellable: false,
    },
    async (progress) => {
      if (onBeforeUninstall) {
        progress.report({
          message: isZh ? "正在停止后台服务…" : "Stopping background service…",
          increment: 30,
        });
        try {
          await onBeforeUninstall();
        } catch {
          /* continue uninstall even if daemon wasn't running */
        }
      }
      progress.report({
        message: isZh ? "正在移除全局 npm 包…" : "Removing global npm packages…",
        increment: 50,
      });
      const res = await runNpm([
        "uninstall",
        "-g",
        "@session-hub/cli",
        "@session-hub/mcp-server",
      ]);
      if (res.code !== 0) {
        const viewBtn = isZh ? "查看日志" : "View Log";
        const msg = isZh
          ? `后台组件卸载失败（退出码 ${res.code}）`
          : `Backend uninstall failed (exit ${res.code})`;
        void vscode.window.showErrorMessage(msg, viewBtn).then((choice) => {
          if (choice === viewBtn) {
            showFailureOutput(msg, res.output);
          }
        });
        return false;
      }
      progress.report({
        message: isZh ? "完成" : "Done",
        increment: 20,
      });
      return true;
    },
  );
  if (ok) {
    void vscode.window.showInformationMessage(
      isZh
        ? "已卸载全局后台组件（本地历史索引 ~/.local/share/session-hub 已保留）"
        : "Global backend packages removed (local index ~/.local/share/session-hub preserved)",
    );
  }
  return ok;
}

let promptedMissingThisSession = false;
let promptedMismatchThisSession = false;

export async function promptInstallShubInTerminal(
  context: vscode.ExtensionContext,
  extensionVersion: string,
  onAfterInstall?: () => Promise<void>,
): Promise<void> {
  if (promptedMissingThisSession || context.globalState.get<boolean>(DISMISS_KEY)) {
    return;
  }
  promptedMissingThisSession = true;
  const isZh = isZhLocale();
  const message = isZh
    ? `Session Hub 需要必备后台组件（v${extensionVersion}）提供本地索引与查询服务，是否立即安装？`
    : `Session Hub requires its local backend (v${extensionVersion}) for indexing and search. Install now?`;
  const installBtn = isZh ? "安装" : "Install";
  const settingsBtn = isZh ? "设置路径" : "Set Path";
  const dismissBtn = isZh ? "暂不" : "Dismiss";

  const choice = await vscode.window.showWarningMessage(
    message,
    installBtn,
    settingsBtn,
    dismissBtn,
  );
  if (choice === installBtn) {
    await installShubWithProgress(extensionVersion, onAfterInstall);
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
  const isZh = isZhLocale();
  const message = isZh
    ? `后台组件版本（${daemon.version}）与插件（${extension.version}）不一致，是否更新？`
    : `Backend version (${daemon.version}) differs from extension (${extension.version}). Update now?`;
  const updateBtn = isZh ? "更新" : "Update";
  const restartBtn = isZh ? "重启" : "Restart";
  const ignoreBtn = isZh ? "忽略" : "Ignore";

  const choice = await vscode.window.showWarningMessage(
    message,
    updateBtn,
    restartBtn,
    ignoreBtn,
  );
  if (choice === updateBtn) {
    await installShubWithProgress(extension.version, onRestartDaemon);
  } else if (choice === restartBtn) {
    await onRestartDaemon();
  }
}

let promptedMcpSkillThisSession = false;

export async function promptInstallMcpAndSkillsIfMissing(
  context: vscode.ExtensionContext,
  isAnyInstalled: boolean,
  onInstallAll: () => Promise<void>,
  onOpenSettings: () => Promise<void>,
): Promise<void> {
  if (
    isAnyInstalled ||
    promptedMcpSkillThisSession ||
    context.globalState.get<boolean>(DISMISS_MCP_SKILL_KEY)
  ) {
    return;
  }
  promptedMcpSkillThisSession = true;
  const isZh = isZhLocale();
  const message = isZh
    ? "尚未为本地 AI 工具安装 Session Hub MCP 与 Skills，是否立即配置？"
    : "Session Hub MCP & Skills are not installed for any local AI client yet. Install now?";
  const installBtn = isZh ? "一键安装" : "Install All";
  const settingsBtn = isZh ? "打开设置" : "Open Settings";
  const dismissBtn = isZh ? "暂不" : "Dismiss";

  const choice = await vscode.window.showInformationMessage(
    message,
    installBtn,
    settingsBtn,
    dismissBtn,
  );
  if (choice === installBtn) {
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: isZh
          ? "Session Hub：正在安装 MCP 与 Skills"
          : "Session Hub: Installing MCP & Skills",
        cancellable: false,
      },
      async (progress) => {
        progress.report({
          message: isZh
            ? "正在配置 Cursor / Claude / Codex…"
            : "Configuring Cursor / Claude / Codex…",
        });
        await onInstallAll();
      },
    );
  } else if (choice === settingsBtn) {
    await onOpenSettings();
  } else if (choice === dismissBtn) {
    await context.globalState.update(DISMISS_MCP_SKILL_KEY, true);
  }
}
