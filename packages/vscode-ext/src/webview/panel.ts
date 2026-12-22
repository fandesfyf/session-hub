import fs from "node:fs";
import path from "node:path";

import {
  type SessionId,
  type UiFromWebviewMessage,
  type WebviewToUiMessage,
} from "@session-hub/core";

import * as vscode from "vscode";

import type { DaemonClient } from "../daemon-client.js";
import { runApplyWithConfirmation } from "./apply-change.js";
import {
  hostArchiveSession,
  hostExportMarkdown,
  hostResumeSession,
} from "./host-actions.js";
import {
  parseInboundWebviewMessage,
  type UiExtensionMessage,
} from "./inbound-message.js";

type HostToWebviewMessage =
  | WebviewToUiMessage
  | {
      type: "changes/detail";
      requestId?: string;
      sessionId: SessionId;
      payloadJson: string;
    };

export type WebviewPage = "session" | "search" | "dashboard";

export interface SessionHubPanelOptions {
  page?: WebviewPage;
  sessionId?: SessionId;
  turn?: number;
}

export class SessionHubPanel {
  public static current: SessionHubPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly daemon: DaemonClient;
  private readonly extensionUri: vscode.Uri;
  private disposed = false;

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    daemon: DaemonClient,
    private readonly initial: SessionHubPanelOptions,
  ) {
    this.panel = panel;
    this.extensionUri = extensionUri;
    this.daemon = daemon;
    this.panel.onDidDispose(() => {
      this.disposed = true;
      SessionHubPanel.current = undefined;
    });
    this.panel.webview.onDidReceiveMessage((msg: unknown) => {
      void this.handleMessage(msg);
    });
  }

  static open(
    context: vscode.ExtensionContext,
    daemon: DaemonClient,
    options: SessionHubPanelOptions = {},
  ): SessionHubPanel {
    if (SessionHubPanel.current) {
      SessionHubPanel.current.panel.reveal();
      SessionHubPanel.current.initialPage(options);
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
      options,
    );
    instance.render();
    SessionHubPanel.current = instance;
    return instance;
  }

  reveal(): void {
    this.panel.reveal();
  }

  private initialPage(options: SessionHubPanelOptions): void {
    if (options.sessionId) {
      void this.openSession(options.sessionId, options.turn);
    } else if (options.page === "dashboard") {
      void this.sendDashboard();
    }
  }

  private render(): void {
    const distDir = vscode.Uri.joinPath(
      this.extensionUri,
      "webview-ui",
      "dist",
    );
    const indexPath = path.join(distDir.fsPath, "index.html");
    const nonce = randomNonce();
    const csp = [
      "default-src 'none'",
      `img-src ${this.panel.webview.cspSource} data:`,
      `font-src ${this.panel.webview.cspSource}`,
      `style-src ${this.panel.webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}' ${this.panel.webview.cspSource}`,
    ].join("; ");

    if (!fs.existsSync(indexPath)) {
      this.panel.webview.html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>Session Hub</title></head>
<body>
  <p>Webview UI 尚未构建。请由 T3-B 执行 <code>pnpm --filter @session-hub/webview-ui build</code>。</p>
  <p>扩展宿主仍会响应 <code>init</code> 消息以联调协议。</p>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    vscode.postMessage({ type: 'init' });
  </script>
</body></html>`;
      return;
    }

    const html = fs.readFileSync(indexPath, "utf8");
  const withCsp = injectCsp(html, csp, this.panel.webview, distDir);
    this.panel.webview.html = withCsp.replace(
      /<script(\s|>)/i,
      `<script nonce="${nonce}"$1`,
    );

    if (this.initial.sessionId) {
      void this.openSession(this.initial.sessionId, this.initial.turn);
    } else if (this.initial.page === "dashboard") {
      void this.sendDashboard();
    }
  }

  private post(message: HostToWebviewMessage): void {
    if (!this.disposed) {
      this.panel.webview.postMessage(message);
    }
  }

  private async handleMessage(raw: unknown): Promise<void> {
    const parsed = parseInboundWebviewMessage(raw);
    if (parsed.kind === "invalid") {
      this.post({
        type: "error",
        message: parsed.message,
        code: "invalid_message",
      });
      return;
    }
    const requestId = parsed.message.requestId;
    try {
      if (parsed.kind === "official") {
        await this.dispatchOfficial(parsed.message);
      } else {
        await this.dispatchExtension(parsed.message);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const code =
        e && typeof e === "object" && "code" in e
          ? String((e as { code: string }).code)
          : undefined;
      this.post({
        type: "error",
        message,
        code,
        requestId,
      });
    }
  }

  private async dispatchExtension(msg: UiExtensionMessage): Promise<void> {
    switch (msg.type) {
      case "usage/fetch":
        await this.sendDashboard(msg.requestId);
        break;
      case "changes/load": {
        const data = await this.daemon.getChanges({
          session_id: msg.sessionId,
          file: msg.file,
          format: msg.format,
          max_chars: 500_000,
        });
        this.post({
          type: "changes/detail",
          requestId: msg.requestId,
          sessionId: msg.sessionId,
          payloadJson: JSON.stringify(data),
        });
        break;
      }
      case "host/resume":
        await hostResumeSession(msg.sessionId, msg.copyOnly === true);
        break;
      case "host/export":
        await hostExportMarkdown(this.daemon, msg.sessionId);
        break;
      case "host/archive":
        await hostArchiveSession(this.daemon, msg.sessionId);
        break;
      default:
        break;
    }
  }

  private async dispatchOfficial(msg: UiFromWebviewMessage): Promise<void> {
    switch (msg.type) {
      case "init": {
        let connected = false;
        try {
          await this.daemon.ensureStarted();
          connected = true;
        } catch {
          connected = false;
        }
        this.post({
          type: "ready",
          daemonConnected: connected,
          requestId: msg.requestId,
        });
        break;
      }
      case "sessions/list": {
        const res = await this.daemon.listRecent({
          cwd: msg.cwd,
          tool: msg.tool,
          limit: msg.limit,
        });
        this.post({
          type: "sessions/list",
          sessions: res.sessions,
          possiblyStale: res.index_freshness.possibly_stale,
          requestId: msg.requestId,
        });
        break;
      }
      case "search": {
        const res = await this.daemon.search({
          query: msg.query,
          mode: msg.mode,
          cursor: msg.cursor,
          tool: msg.tool,
          cwd: msg.cwd,
        });
        this.post({
          type: "search/results",
          query: msg.query,
          mode: msg.mode,
          sessions: res.sessions,
          hint: res.hint,
          nextCursor: res.next_cursor,
          requestId: msg.requestId,
        });
        break;
      }
      case "session/open": {
        const sessionId = msg.sessionId as SessionId;
        await this.openSession(sessionId, msg.turn, msg.requestId);
        break;
      }
      case "timeline/open": {
        const res = await this.daemon.fileTimeline({ file: msg.file });
        this.post({
          type: "timeline/file",
          fileQuery: res.file_query,
          sessions: res.sessions.map((s) => ({
            session_id: s.session_id,
            title: s.title,
            provider: s.provider,
            change_count: s.change_count,
            last_modified: s.last_modified,
          })),
          requestId: msg.requestId,
        });
        break;
      }
      case "apply/preview": {
        const sessionId = msg.sessionId as SessionId;
        const result = await runApplyWithConfirmation(this.daemon, {
          sessionId,
          turnIndex: msg.turnIndex,
          filePath: msg.filePath,
          action: msg.action,
        });
        if (!result.ok) {
          if (result.message !== "Cancelled by user.") {
            this.post({
              type: "error",
              message: result.message,
              requestId: msg.requestId,
            });
          }
          break;
        }
        if (result.applied) {
          void vscode.window.showInformationMessage(
            `${msg.action} completed: ${result.filePath}`,
          );
        }
        break;
      }
      case "meta": {
        await this.daemon.meta({
          session_id: msg.sessionId,
          action: msg.action,
          custom_title: msg.customTitle,
        });
        const res = await this.daemon.listRecent({ limit: 50 });
        this.post({
          type: "sessions/list",
          sessions: res.sessions,
          possiblyStale: res.index_freshness.possibly_stale,
          requestId: msg.requestId,
        });
        break;
      }
      default:
        break;
    }
  }

  private async openSession(
    sessionId: SessionId,
    turn?: number,
    requestId?: string,
  ): Promise<void> {
    const detail = await this.daemon.getSession(sessionId, {
      turn,
      turn_limit: 50,
      max_chars: 200_000,
    });
    this.post({
      type: "session/detail",
      requestId,
      sessionId: detail.session_id,
      title: detail.title,
      turnsJson: JSON.stringify(detail.turns),
      truncated: detail.truncated,
    });
  }

  private async sendDashboard(requestId?: string): Promise<void> {
    const usage = await this.daemon.usage({ group_by: "day" });
    const index = await this.daemon.indexStatus();
    this.post({
      type: "usage/dashboard",
      requestId,
      payloadJson: JSON.stringify({ usage, index }),
    });
  }
}

function randomNonce(): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let text = "";
  for (let i = 0; i < 32; i++) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}

function injectCsp(
  html: string,
  csp: string,
  webview: vscode.Webview,
  distDir: vscode.Uri,
): string {
  const base = webview.asWebviewUri(distDir);
  let out = html;
  const cspTag = `<meta http-equiv="Content-Security-Policy" content="${csp}">`;
  if (/<meta[^>]+Content-Security-Policy/i.test(out)) {
    out = out.replace(
      /<meta[^>]+Content-Security-Policy[^>]*>/i,
      cspTag,
    );
  } else {
    out = out.replace(/<head>/i, `<head>\n${cspTag}\n<base href="${base}/">`);
  }
  return out.replace(/(src|href)="\.?\//g, `$1="${base}/`);
}