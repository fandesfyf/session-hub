import * as vscode from "vscode";

import type { SessionMetaStore } from "../session-meta-store.js";
import type { DaemonClient } from "../daemon-client.js";
import { buildWebviewHtml } from "./html.js";
import type { HostToWebviewMessage } from "./message-host.js";
import { SessionHubMessageHost } from "./message-host.js";
import { navigateMessageForOptions } from "./panel-routing.js";
import type { PanelView } from "./parse-utils.js";
import type { SessionId } from "@session-hub/core";

export type SessionHubPanelPage =
  | "session"
  | "search"
  | "dashboard"
  | "detail"
  | "diff"
  | "setup"
  | "agents";

export interface SessionHubPanelOptions {
  page?: SessionHubPanelPage;
  sessionId?: SessionId;
  turn?: number;
}

export class SessionHubPanel {
  public static current: SessionHubPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly host: SessionHubMessageHost;
  private disposed = false;

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    daemon: DaemonClient,
    context: vscode.ExtensionContext,
    metaStore: SessionMetaStore,
    initial: SessionHubPanelOptions,
  ) {
    this.panel = panel;
    this.host = new SessionHubMessageHost({
      daemon,
      context,
      metaStore,
      mode: "panel",
      post: (message) => this.post(message),
    });
    this.panel.onDidDispose(() => {
      this.disposed = true;
      this.host.dispose();
      SessionHubPanel.current = undefined;
    });
    this.panel.webview.onDidReceiveMessage((msg: unknown) => {
      void this.host.handleMessage(msg);
    });
    this.panel.webview.html = buildWebviewHtml(
      this.panel.webview,
      extensionUri,
      "panel",
    );
    this.applyInitial(initial);
  }

  static open(
    context: vscode.ExtensionContext,
    daemon: DaemonClient,
    metaStore: SessionMetaStore,
    options: SessionHubPanelOptions = {},
  ): SessionHubPanel {
    if (SessionHubPanel.current) {
      SessionHubPanel.current.panel.reveal();
      SessionHubPanel.current.applyInitial(options);
      return SessionHubPanel.current;
    }
    const panel = vscode.window.createWebviewPanel(
      "sessionHub",
      "Session Hub",
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(context.extensionUri, "webview-ui", "dist"),
        ],
      },
    );
    const instance = new SessionHubPanel(
      panel,
      context.extensionUri,
      daemon,
      context,
      metaStore,
      options,
    );
    SessionHubPanel.current = instance;
    return instance;
  }

  static postToWebview(message: HostToWebviewMessage): boolean {
    const cur = SessionHubPanel.current;
    if (!cur || cur.disposed) {
      return false;
    }
    cur.post(message);
    return true;
  }

  reveal(): void {
    this.panel.reveal();
  }

  private post(message: HostToWebviewMessage): void {
    if (!this.disposed) {
      void this.panel.webview.postMessage(message);
    }
  }

  private applyInitial(options: SessionHubPanelOptions): void {
    const nav = navigateMessageForOptions(options);
    this.post({
      type: "ui/navigate",
      view: nav.view,
      sessionId: nav.sessionId,
      turn: nav.turn,
    });
    if (options.sessionId && nav.view === "detail") {
      void this.host.openSession(options.sessionId, options.turn);
    } else if (options.page === "dashboard" || nav.view === "dashboard") {
      void this.host.handleMessage({ type: "usage/fetch" });
    } else if (options.page === "agents" || nav.view === "agents") {
      void this.host.handleMessage({ type: "agents/scan" });
    }
  }
}

export type { PanelView };