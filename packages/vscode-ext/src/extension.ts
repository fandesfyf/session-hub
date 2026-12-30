import * as vscode from "vscode";

import { registerCommands } from "./commands.js";
import { DaemonClient, resolveShubExecutable } from "./daemon-client.js";
import { getExtensionBuildMeta } from "./ext-build-meta.js";
import {
  isShubMissingError,
  promptInstallShubInTerminal,
  promptVersionMismatch,
} from "./lib/shub-install-prompt.js";
import { SessionMetaStore } from "./session-meta-store.js";
import { TimelineTreeProvider } from "./views/timeline-tree.js";
import { SessionHubStatusBar } from "./views/status-bar.js";
import { SessionHubSidebarProvider } from "./webview/sidebar-provider.js";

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

  daemonClient = new DaemonClient({
    resolveShub,
    backgroundIndex: () => cfg().get<boolean>("backgroundIndex", true),
    maxLoadRatio: () => cfg().get<number>("maxLoadRatio", 0.75),
  });
  const daemon = daemonClient;
  const metaStore = new SessionMetaStore(context.workspaceState);

  const sidebarProvider = new SessionHubSidebarProvider(
    context.extensionUri,
    daemon,
    context,
    metaStore,
  );
  const timelineTree = new TimelineTreeProvider(daemon);
  const statusBar = new SessionHubStatusBar(daemon);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      SessionHubSidebarProvider.viewId,
      sidebarProvider,
    ),
    vscode.window.registerTreeDataProvider("sessionHub.timeline", timelineTree),
    ...registerCommands({
      context,
      daemon,
      metaStore,
      sidebarProvider,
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

  const extensionMeta = getExtensionBuildMeta();
  void daemon.ensureStarted().then(
    async () => {
      sidebarProvider.refresh();
      void statusBar.refresh();
      try {
        const health = await daemon.health();
        if (health.version && health.version !== extensionMeta.version) {
          void promptVersionMismatch(
            extensionMeta,
            {
              version: health.version,
              commit: health.commit,
              buildDate: health.build_date,
            },
            async () => {
              await daemon.restart();
              sidebarProvider.refresh();
              void statusBar.refresh();
            },
          );
        }
      } catch {
        /* ignore health probe failure during startup */
      }
    },
    (e: unknown) => {
      if (isShubMissingError(e)) {
        void promptInstallShubInTerminal(context, extensionMeta.version, async () => {
          await daemon.restart();
          sidebarProvider.refresh();
          void statusBar.refresh();
        });
        return;
      }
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