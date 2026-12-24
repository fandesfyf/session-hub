import * as vscode from "vscode";

import type { DaemonClient } from "../daemon-client.js";
import type { SessionMetaStore } from "../session-meta-store.js";
import { buildWebviewHtml } from "./html.js";
import { SessionHubMessageHost } from "./message-host.js";

export class SessionHubSidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewId = "sessionHub.sessions";

  private view: vscode.WebviewView | undefined;
  private host: SessionHubMessageHost | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly daemon: DaemonClient,
    private readonly context: vscode.ExtensionContext,
    private readonly metaStore: SessionMetaStore,
  ) {}

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.extensionUri, "webview-ui", "dist"),
      ],
    };
    webviewView.webview.html = buildWebviewHtml(
      webviewView.webview,
      this.extensionUri,
      "sidebar",
    );

    this.host = new SessionHubMessageHost({
      daemon: this.daemon,
      context: this.context,
      metaStore: this.metaStore,
      mode: "sidebar",
      post: (message) => {
        void webviewView.webview.postMessage(message);
      },
    });

    webviewView.webview.onDidReceiveMessage((raw: unknown) => {
      void this.host?.handleMessage(raw);
    });

    webviewView.onDidDispose(() => {
      this.host?.dispose();
      this.host = undefined;
    });
  }

  /** Ask UI to refresh session list (T-UI-B may listen for `host/refresh`). */
  refresh(): void {
    if (this.view) {
      void this.view.webview.postMessage({ type: "host/refresh" });
    }
  }
}