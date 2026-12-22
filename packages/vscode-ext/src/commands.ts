import { spawn } from "node:child_process";

import { PRIMARY_PROVIDER_IDS, type SessionId } from "@session-hub/core";

import * as vscode from "vscode";

import type { DaemonClient } from "./daemon-client.js";
import { resolveShubExecutable } from "./daemon-client.js";
import { buildResumeCommandForSession } from "./resume.js";
import { SessionMetaStore } from "./session-meta-store.js";
import { SessionHubPanel } from "./webview/panel.js";
import type { SessionsTreeProvider } from "./views/sessions-tree.js";
import type { TimelineTreeProvider } from "./views/timeline-tree.js";
import type { SessionHubStatusBar } from "./views/status-bar.js";

export interface CommandDeps {
  context: vscode.ExtensionContext;
  daemon: DaemonClient;
  metaStore: SessionMetaStore;
  sessionsTree: SessionsTreeProvider;
  timelineTree: TimelineTreeProvider;
  statusBar: SessionHubStatusBar;
}

function resolveShub(context: vscode.ExtensionContext): string {
  const cfg = vscode.workspace.getConfiguration("sessionHub");
  const configured = cfg.get<string>("shubPath");
  const roots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
  return resolveShubExecutable({
    configuredPath: configured,
    workspaceRoots: roots,
    extensionPath: context.extensionPath,
  });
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

function runShubCli(
  context: vscode.ExtensionContext,
  args: string[],
): Promise<{ code: number | null; output: string }> {
  const shub = resolveShub(context);
  const isJs = shub.endsWith(".js");
  return new Promise((resolve) => {
    const proc = isJs
      ? spawn(process.execPath, [shub, ...args], { stdio: ["ignore", "pipe", "pipe"] })
      : spawn(shub, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    proc.stdout?.on("data", (c) => {
      out += c.toString();
    });
    proc.stderr?.on("data", (c) => {
      out += c.toString();
    });
    proc.on("close", (code) => resolve({ code, output: out }));
  });
}

export function registerCommands(deps: CommandDeps): vscode.Disposable[] {
  const { context, daemon, metaStore, sessionsTree, timelineTree, statusBar } =
    deps;
  const disposables: vscode.Disposable[] = [];

  const register = (id: string, handler: (...args: unknown[]) => unknown) => {
    disposables.push(vscode.commands.registerCommand(id, handler));
  };

  register("session-hub.openPanel", () => {
    SessionHubPanel.open(context, daemon);
  });

  register("session-hub.openSearch", () => {
    SessionHubPanel.open(context, daemon, { page: "search" });
  });

  register("session-hub.openDashboard", () => {
    SessionHubPanel.open(context, daemon, { page: "dashboard" });
    statusBar.openDashboard();
  });

  register("session-hub.openSession", async (...args: unknown[]) => {
    const sessionId = args[0] as SessionId;
    const turn = args[1] as number | undefined;
    SessionHubPanel.open(context, daemon, { sessionId, turn });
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
        sessionsTree.refresh();
        timelineTree.refresh();
        void vscode.window.showInformationMessage(
          `Indexed ${res.indexed_files} file(s) in ${res.duration_ms}ms`,
        );
      },
    );
  });

  register("session-hub.refreshViews", async () => {
    sessionsTree.refresh();
    timelineTree.refresh();
    await statusBar.refresh();
  });

  register("session-hub.filterProvider", async () => {
    const pick = await vscode.window.showQuickPick(
      ["(all)", ...PRIMARY_PROVIDER_IDS],
      { title: "Filter by provider" },
    );
    if (!pick) {
      return;
    }
    sessionsTree.filters.tool =
      pick === "(all)" ? undefined : (pick as (typeof PRIMARY_PROVIDER_IDS)[number]);
    sessionsTree.refresh();
  });

  register("session-hub.filterKeyword", async () => {
    const kw = await vscode.window.showInputBox({
      title: "Filter sessions by keyword",
      placeHolder: "title, cwd, session id…",
      value: sessionsTree.filters.keyword ?? "",
    });
    if (kw === undefined) {
      return;
    }
    sessionsTree.filters.keyword = kw.trim() || undefined;
    sessionsTree.refresh();
  });

  register("session-hub.resumeInTerminal", async (...args: unknown[]) => {
    let sessionId = args[0] as SessionId | undefined;
    sessionId ??= await pickSessionId(daemon, "Resume session in terminal");
    if (!sessionId) {
      return;
    }
    const cmd = buildResumeCommandForSession(sessionId);
    const term = vscode.window.createTerminal({
      name: `Resume ${sessionId}`,
    });
    term.show();
    term.sendText(cmd);
  });

  register("session-hub.copyResumeCommand", async (...args: unknown[]) => {
    let sessionId = args[0] as SessionId | undefined;
    sessionId ??= await pickSessionId(daemon, "Copy resume command");
    if (!sessionId) {
      return;
    }
    const cmd = buildResumeCommandForSession(sessionId);
    await vscode.env.clipboard.writeText(cmd);
    void vscode.window.showInformationMessage("Resume command copied.");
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
    sessionsTree.refresh();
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
    const target = await vscode.window.showQuickPick(
      ["all", "cursor", "claude", "codex"],
      { title: "Install session-hub MCP config" },
    );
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
    const { code, output } = await runShubCli(context, ["install-skill"]);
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