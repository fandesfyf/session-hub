import * as vscode from "vscode";

import { registerCommands } from "./commands.js";
import { DaemonClient, resolveShubExecutable } from "./daemon-client.js";
import { SessionMetaStore } from "./session-meta-store.js";
import { SessionsTreeProvider } from "./views/sessions-tree.js";
import { TimelineTreeProvider } from "./views/timeline-tree.js";
import { SessionHubStatusBar } from "./views/status-bar.js";

let daemonClient: DaemonClient | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const cfg = () => vscode.workspace.getConfiguration("sessionHub");
  const resolveShub = () => {
    const configured = cfg().get<string>("shubPath");
    const roots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
    return resolveShubExecutable({
      configuredPath: configured,
      workspaceRoots: roots,
      extensionPath: context.extensionPath,
    });
  };

  daemonClient = new DaemonClient({ resolveShub });
  const daemon = daemonClient;
  const metaStore = new SessionMetaStore(context.workspaceState);

  const sessionsTree = new SessionsTreeProvider(daemon, metaStore);
  const timelineTree = new TimelineTreeProvider(daemon);
  const statusBar = new SessionHubStatusBar(daemon, () => {
    void vscode.commands.executeCommand("session-hub.openDashboard");
  });

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider("sessionHub.sessions", sessionsTree),
    vscode.window.registerTreeDataProvider("sessionHub.timeline", timelineTree),
    ...registerCommands({
      context,
      daemon,
      metaStore,
      sessionsTree,
      timelineTree,
      statusBar,
    }),
  );

  statusBar.show();
  const autoRefresh = cfg().get<boolean>("autoRefresh", true);
  if (autoRefresh) {
    statusBar.startAutoRefresh(60_000);
  }

  const onActiveEditor = (editor: vscode.TextEditor | undefined) => {
    const path = editor?.document.uri.fsPath;
    if (path && !editor.document.uri.scheme.startsWith("untitled")) {
      timelineTree.setActiveFile(path);
    }
  };
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(onActiveEditor),
  );
  onActiveEditor(vscode.window.activeTextEditor);

  void daemon.ensureStarted().then(
    () => {
      sessionsTree.refresh();
      void statusBar.refresh();
    },
    (e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e);
      void vscode.window.showWarningMessage(
        `Session Hub daemon not ready: ${msg}`,
      );
    },
  );
}

export async function deactivate(): Promise<void> {
  await daemonClient?.stop();
  daemonClient = undefined;
}