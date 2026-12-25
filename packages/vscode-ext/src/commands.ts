import type { SessionId } from "@session-hub/core";

import * as vscode from "vscode";

import type { DaemonClient } from "./daemon-client.js";
import { hostResumeSession } from "./webview/host-actions.js";
import { SessionMetaStore } from "./session-meta-store.js";
import {
  INSTALL_TARGETS,
  runShubCli,
  type InstallTarget,
} from "./lib/shub-cli.js";
import { SessionHubPanel } from "./webview/panel.js";
import type { SessionHubSidebarProvider } from "./webview/sidebar-provider.js";
import type { TimelineTreeProvider } from "./views/timeline-tree.js";
import type { SessionHubStatusBar } from "./views/status-bar.js";

export interface CommandDeps {
  context: vscode.ExtensionContext;
  daemon: DaemonClient;
  metaStore: SessionMetaStore;
  sidebarProvider: SessionHubSidebarProvider;
  timelineTree: TimelineTreeProvider;
  statusBar: SessionHubStatusBar;
}

async function lookupSessionCwd(
  daemon: DaemonClient,
  sessionId: SessionId,
): Promise<string | undefined> {
  try {
    const page = await daemon.listRecent({ limit: 10_000, include_hidden: true });
    return page.sessions.find((s) => s.session_id === sessionId)?.cwd;
  } catch {
    return undefined;
  }
}

async function pickSessionId(
  daemon: DaemonClient,
  prompt: string,
): Promise<SessionId | undefined> {
  const res = await daemon.listRecent({ limit: 50 });
  const pick = await vscode.window.showQuickPick(
    res.sessions.map((s) => ({
      label: s.title,
      description: `${s.provider} · ${s.session_id}`,
      id: s.session_id,
    })),
    { title: prompt },
  );
  return pick?.id as SessionId | undefined;
}

async function pickInstallTarget(title: string): Promise<InstallTarget | undefined> {
  const pick = await vscode.window.showQuickPick([...INSTALL_TARGETS], { title });
  return pick as InstallTarget | undefined;
}

export function registerCommands(deps: CommandDeps): vscode.Disposable[] {
  const {
    context,
    daemon,
    metaStore,
    sidebarProvider,
    timelineTree,
    statusBar,
  } = deps;
  const disposables: vscode.Disposable[] = [];

  const register = (id: string, handler: (...args: unknown[]) => unknown) => {
    disposables.push(vscode.commands.registerCommand(id, handler));
  };

  const openPanel = (options: Parameters<typeof SessionHubPanel.open>[3]) => {
    SessionHubPanel.open(context, daemon, metaStore, options);
  };

  register("session-hub.openPanel", () => {
    openPanel({});
  });

  register("session-hub.openSearch", () => {
    openPanel({ page: "search" });
  });

  register("session-hub.openDashboard", () => {
    openPanel({ page: "dashboard" });
  });

  register("session-hub.openSession", async (...args: unknown[]) => {
    const sessionId = args[0] as SessionId;
    const turn = args[1] as number | undefined;
    openPanel({ page: "detail", sessionId, turn });
  });

  register("session-hub.refreshIndex", async () => {
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: "Session Hub: reindexing…",
      },
      async () => {
        const res = await daemon.reindex({ full: false });
        await statusBar.refresh();
        sidebarProvider.refresh();
        timelineTree.refresh();
        void vscode.window.showInformationMessage(
          `Indexed ${res.indexed_files} file(s) in ${res.duration_ms}ms`,
        );
      },
    );
  });

  register("session-hub.refreshViews", async () => {
    sidebarProvider.refresh();
    timelineTree.refresh();
    await statusBar.refresh();
  });

  register("session-hub.filterProvider", async () => {
    void vscode.window.showInformationMessage(
      "请在侧边栏 Session Hub 面板内使用分类 / Provider 筛选。",
    );
  });

  register("session-hub.filterKeyword", async () => {
    void vscode.window.showInformationMessage(
      "请在侧边栏 Session Hub 面板内使用搜索框筛选。",
    );
  });

  register("session-hub.resumeInTerminal", async (...args: unknown[]) => {
    let sessionId = args[0] as SessionId | undefined;
    sessionId ??= await pickSessionId(daemon, "Resume session in terminal");
    if (!sessionId) {
      return;
    }
    const cwd = await lookupSessionCwd(daemon, sessionId);
    await hostResumeSession(sessionId, false, { cwd });
  });

  register("session-hub.copyResumeCommand", async (...args: unknown[]) => {
    let sessionId = args[0] as SessionId | undefined;
    sessionId ??= await pickSessionId(daemon, "Copy resume command");
    if (!sessionId) {
      return;
    }
    const cwd = await lookupSessionCwd(daemon, sessionId);
    await hostResumeSession(sessionId, true, { cwd });
  });

  register("session-hub.exportMarkdown", async (...args: unknown[]) => {
    let sessionId = args[0] as SessionId | undefined;
    sessionId ??= await pickSessionId(daemon, "Export to Markdown");
    if (!sessionId) {
      return;
    }
    const res = await daemon.exportSessions({
      session_ids: [sessionId],
      format: "markdown",
    });
    if (res.files[0]) {
      const doc = await vscode.workspace.openTextDocument(res.files[0]);
      await vscode.window.showTextDocument(doc);
    }
  });

  register("session-hub.archiveSession", async (...args: unknown[]) => {
    let sessionId = args[0] as SessionId | undefined;
    sessionId ??= await pickSessionId(daemon, "Archive session");
    if (!sessionId) {
      return;
    }
    const res = await daemon.archive({ action: "archive", session_id: sessionId });
    void vscode.window.showInformationMessage(
      res.archive_path ? `Archived to ${res.archive_path}` : "Archived.",
    );
  });

  const metaCommand = async (
    action: "pin" | "unpin" | "hide" | "unhide" | "delete" | "rename",
    sessionId?: SessionId,
  ) => {
    let id = sessionId;
    id ??= await pickSessionId(daemon, `Session: ${action}`);
    if (!id) {
      return;
    }
    let customTitle: string | undefined;
    if (action === "rename") {
      const title = await vscode.window.showInputBox({ title: "New title" });
      if (title === undefined) {
        return;
      }
      customTitle = title;
    }
    if (action === "delete") {
      const ok = await vscode.window.showWarningMessage(
        `Delete ${id} from index?`,
        { modal: true },
        "Delete",
      );
      if (ok !== "Delete") {
        return;
      }
    }
    const res = await daemon.meta({
      session_id: id,
      action,
      custom_title: customTitle,
    });
    if (res.pinned !== undefined) {
      await metaStore.patch(id, { pinned: res.pinned });
    }
    if (res.hidden !== undefined) {
      await metaStore.patch(id, { hidden: res.hidden });
    }
    sidebarProvider.refresh();
  };

  register("session-hub.pinSession", async (...args: unknown[]) => {
    await metaCommand("pin", args[0] as SessionId | undefined);
  });
  register("session-hub.unpinSession", async (...args: unknown[]) => {
    await metaCommand("unpin", args[0] as SessionId | undefined);
  });
  register("session-hub.hideSession", async (...args: unknown[]) => {
    await metaCommand("hide", args[0] as SessionId | undefined);
  });
  register("session-hub.unhideSession", async (...args: unknown[]) => {
    await metaCommand("unhide", args[0] as SessionId | undefined);
  });
  register("session-hub.renameSession", async (...args: unknown[]) => {
    await metaCommand("rename", args[0] as SessionId | undefined);
  });
  register("session-hub.deleteSession", async (...args: unknown[]) => {
    await metaCommand("delete", args[0] as SessionId | undefined);
  });

  register("session-hub.installMcp", async () => {
    const target = await pickInstallTarget("Install session-hub MCP config");
    if (!target) {
      return;
    }
    const { code, output } = await runShubCli(context, [
      "install-mcp",
      "--target",
      target,
    ]);
    if (code === 0) {
      void vscode.window.showInformationMessage("MCP config updated.");
    } else {
      void vscode.window.showErrorMessage(output || `install-mcp failed (${String(code)})`);
    }
  });

  register("session-hub.installSkill", async () => {
    const target = await pickInstallTarget("Install session-hub Agent Skill");
    if (!target) {
      return;
    }
    const { code, output } = await runShubCli(context, [
      "install-skill",
      "--target",
      target,
    ]);
    if (code === 0) {
      void vscode.window.showInformationMessage("Skill installed.");
    } else {
      void vscode.window.showErrorMessage(output || `install-skill failed (${String(code)})`);
    }
  });

  register("session-hub.doctor", async () => {
    const { code, output } = await runShubCli(context, ["doctor"]);
    const channel = vscode.window.createOutputChannel("Session Hub Doctor");
    channel.clear();
    channel.appendLine(output);
    channel.show();
    if (code !== 0) {
      void vscode.window.showWarningMessage("Doctor reported issues — see output.");
    }
  });

  register("session-hub.reconnectDaemon", async () => {
    try {
      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "Session Hub: 正在重连 Daemon…",
        },
        async () => {
          await daemon.reconnect();
        },
      );
      sidebarProvider.refresh();
      timelineTree.refresh();
      await statusBar.refresh();
      void vscode.window.showInformationMessage("Session Hub 已重新连接");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await statusBar.refresh();
      void vscode.window.showErrorMessage(`重连失败：${msg}`);
    }
  });

  register("session-hub.showVersion", async () => {
    try {
      const health = await daemon.health();
      void vscode.window.showInformationMessage(
        `Session Hub ext 0.0.0 · daemon ${health.version} · uptime ${health.uptime_seconds}s`,
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      void vscode.window.showErrorMessage(msg);
    }
  });

  return disposables;
}