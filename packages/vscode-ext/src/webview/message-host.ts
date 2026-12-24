import {
  type SessionId,
  type UiFromWebviewMessage,
  type WebviewToUiMessage,
} from "@session-hub/core";

import * as vscode from "vscode";

import type { DaemonClient } from "../daemon-client.js";
import { runShubCli } from "../lib/shub-cli.js";
import type { SessionMetaStore } from "../session-meta-store.js";
import { runApplyWithConfirmation } from "./apply-change.js";
import type { WebviewShellMode } from "./html.js";
import {
  hostArchiveSession,
  hostExportMarkdown,
  hostRenameSession,
  hostResumeSession,
} from "./host-actions.js";
import {
  parseInboundWebviewMessage,
  type UiExtensionMessage,
} from "./inbound-message.js";
import type { PanelView } from "./parse-utils.js";
import { panelOptionsFromView } from "./panel-routing.js";
import { SessionHubPanel } from "./panel.js";
import {
  buildSessionFacets,
  enrichSessions,
  filterSessionsByModel,
  filterSessionsByQuery,
  hasActiveListFilters,
  providerFromSessionId,
  type EnrichedSessionRow,
} from "./sessions-enrich.js";
import { collectSetupStatus, type SetupStatusPayload } from "./setup-status.js";
import { buildUsageDashboardPayload } from "./dashboard-payload.js";

export type SessionListFacetsPayload = {
  totalSessions: number;
  byProvider: Record<string, { count: number; models: Record<string, number> }>;
};

export type SessionsListHostMessage = {
  type: "sessions/list";
  sessions: EnrichedSessionRow[];
  possiblyStale?: boolean;
  requestId?: string;
  currentWorkspace?: string;
  totalCount?: number;
  facets?: SessionListFacetsPayload;
};

export type SessionDetailHostMessage = {
  type: "session/detail";
  sessionId: SessionId;
  title: string;
  turnsJson: string;
  truncated?: boolean;
  requestId?: string;
  cwd?: string;
  provider?: string;
  lastModified?: string;
  startTime?: string;
  totalTurns?: number;
  filesChanged?: string[];
  metaJson?: string;
};

export type HostToWebviewMessage =
  | Exclude<WebviewToUiMessage, { type: "sessions/list" } | { type: "session/detail" }>
  | SessionsListHostMessage
  | SessionDetailHostMessage
  | {
      type: "changes/detail";
      requestId?: string;
      sessionId: SessionId;
      payloadJson: string;
    }
  | {
      type: "setup/status";
      requestId?: string;
      status: SetupStatusPayload;
    }
  | {
      type: "ui/navigate";
      requestId?: string;
      view: PanelView;
      sessionId?: SessionId;
      turn?: number;
    }
  | {
      type: "ready";
      daemonConnected: boolean;
      requestId?: string;
      mode?: WebviewShellMode;
    };

export interface SessionHubMessageHostDeps {
  daemon: DaemonClient;
  context: vscode.ExtensionContext;
  metaStore: SessionMetaStore;
  mode: WebviewShellMode;
  post: (message: HostToWebviewMessage) => void;
}

export class SessionHubMessageHost {
  constructor(private readonly deps: SessionHubMessageHostDeps) {}

  async handleMessage(raw: unknown): Promise<void> {
    const parsed = parseInboundWebviewMessage(raw);
    if (parsed.kind === "invalid") {
      this.deps.post({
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
      this.deps.post({
        type: "error",
        message,
        code,
        requestId,
      });
    }
  }

  private postSetupStatus(requestId?: string): void {
    this.deps.post({
      type: "setup/status",
      requestId,
      status: collectSetupStatus(),
    });
  }

  private async dispatchExtension(msg: UiExtensionMessage): Promise<void> {
    switch (msg.type) {
      case "setup/status":
        this.postSetupStatus(msg.requestId);
        break;
      case "setup/install-mcp": {
        const { code, output } = await runShubCli(this.deps.context, [
          "install-mcp",
          "--target",
          msg.target,
        ]);
        if (code !== 0) {
          throw new Error(output || `install-mcp failed (${String(code)})`);
        }
        this.postSetupStatus(msg.requestId);
        break;
      }
      case "setup/install-skill": {
        const { code, output } = await runShubCli(this.deps.context, [
          "install-skill",
          "--target",
          msg.target,
        ]);
        if (code !== 0) {
          throw new Error(output || `install-skill failed (${String(code)})`);
        }
        this.postSetupStatus(msg.requestId);
        break;
      }
      case "setup/install-all": {
        const mcpRes = await runShubCli(this.deps.context, [
          "install-mcp",
          "--target",
          "all",
        ]);
        if (mcpRes.code !== 0) {
          throw new Error(mcpRes.output || `install-mcp failed (${String(mcpRes.code)})`);
        }
        const skillRes = await runShubCli(this.deps.context, [
          "install-skill",
          "--target",
          "all",
        ]);
        if (skillRes.code !== 0) {
          throw new Error(skillRes.output || `install-skill failed (${String(skillRes.code)})`);
        }
        this.postSetupStatus(msg.requestId);
        break;
      }
      case "panel/open":
        this.openMainPanel(msg.view, msg.sessionId, msg.turn);
        break;
      case "sessions/list":
        await this.postSessionsList(msg);
        break;
      case "usage/fetch":
        await this.sendDashboard(msg.requestId);
        break;
      case "changes/load": {
        const data = await this.deps.daemon.getChanges({
          session_id: msg.sessionId,
          file: msg.file,
          format: msg.format,
          max_chars: 500_000,
        });
        this.deps.post({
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
        await hostExportMarkdown(this.deps.daemon, msg.sessionId);
        break;
      case "host/archive":
        await hostArchiveSession(this.deps.daemon, msg.sessionId);
        break;
      case "host/rename": {
        const renamed = await hostRenameSession(
          this.deps.daemon,
          msg.sessionId,
          msg.title,
          (current) =>
            vscode.window.showInputBox({
              title: "重命名会话",
              prompt: "新标题",
              value: current,
            }),
        );
        if (renamed) {
          await this.openSession(msg.sessionId, undefined, msg.requestId);
          await this.postSessionsList({ type: "sessions/list", limit: 100 });
        }
        break;
      }
      default:
        break;
    }
  }

  private openMainPanel(
    view: PanelView,
    sessionId?: SessionId,
    turn?: number,
  ): void {
    const options = panelOptionsFromView(view, sessionId, turn);
    SessionHubPanel.open(
      this.deps.context,
      this.deps.daemon,
      this.deps.metaStore,
      options,
    );
    SessionHubPanel.postToWebview({
      type: "ui/navigate",
      view,
      sessionId,
      turn,
    });
  }

  private async postSessionsList(
    msg: Extract<UiExtensionMessage, { type: "sessions/list" }>,
  ): Promise<void> {
    const daemonLimit = Math.min(msg.limit ?? 200, 100);
    let sessions;
    let possiblyStale = false;
    const query = msg.query?.trim();

    if (query) {
      const res = await this.deps.daemon.search({
        query,
        mode: "quick",
        tool: msg.tool,
        cwd: msg.cwd,
        limit: daemonLimit,
      });
      sessions = res.sessions;
      possiblyStale = res.index_freshness?.possibly_stale ?? false;
    } else {
      const res = await this.deps.daemon.listRecent({
        cwd: msg.cwd,
        tool: msg.tool,
        limit: daemonLimit,
        include_hidden: msg.includeHidden === true,
      });
      sessions = res.sessions;
      possiblyStale = res.index_freshness.possibly_stale;
    }

    let enriched = enrichSessions(sessions, this.deps.metaStore);
    if (!msg.includeHidden) {
      enriched = enriched.filter((s) => !s.hidden);
    }
    enriched = filterSessionsByQuery(enriched, msg.query);
    enriched = filterSessionsByModel(enriched, msg.model);

    const filters = {
      tool: msg.tool,
      cwd: msg.cwd,
      query: msg.query,
      model: msg.model,
      includeHidden: msg.includeHidden,
    };
    let totalCount = enriched.length;
    if (!hasActiveListFilters(filters)) {
      try {
        const index = await this.deps.daemon.indexStatus();
        totalCount = index.session_count;
      } catch {
        totalCount = enriched.length;
      }
    }

    const currentWorkspace =
      vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

    const rawFacets = buildSessionFacets(enriched);
    const byProvider: Record<string, { count: number; models: Record<string, number> }> = {
      cursor: { count: 0, models: {} },
      codex: { count: 0, models: {} },
      claude: { count: 0, models: {} },
      antigravity: { count: 0, models: {} },
      grok: { count: 0, models: {} },
    };
    for (const f of rawFacets) {
      const modelsMap: Record<string, number> = {};
      for (const m of f.models) {
        modelsMap[m.model] = m.count;
      }
      byProvider[f.provider] = { count: f.count, models: modelsMap };
    }

    this.deps.post({
      type: "sessions/list",
      sessions: enriched,
      possiblyStale,
      requestId: msg.requestId,
      currentWorkspace,
      totalCount,
      facets: {
        totalSessions: totalCount,
        byProvider,
      },
    });
  }

  private async dispatchOfficial(msg: UiFromWebviewMessage): Promise<void> {
    switch (msg.type) {
      case "init": {
        let connected = false;
        try {
          await this.deps.daemon.ensureStarted();
          connected = true;
        } catch {
          connected = false;
        }
        this.deps.post({
          type: "ready",
          daemonConnected: connected,
          requestId: msg.requestId,
          mode: this.deps.mode,
        });
        break;
      }
      case "sessions/list": {
        await this.postSessionsList({
          type: "sessions/list",
          requestId: msg.requestId,
          cwd: msg.cwd,
          tool: msg.tool,
          limit: msg.limit,
        });
        break;
      }
      case "search": {
        const res = await this.deps.daemon.search({
          query: msg.query,
          mode: msg.mode,
          cursor: msg.cursor,
          tool: msg.tool,
          cwd: msg.cwd,
        });
        this.deps.post({
          type: "search/results",
          query: msg.query,
          mode: msg.mode,
          sessions: enrichSessions(res.sessions, this.deps.metaStore),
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
        const res = await this.deps.daemon.fileTimeline({ file: msg.file });
        this.deps.post({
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
        const result = await runApplyWithConfirmation(this.deps.daemon, {
          sessionId,
          turnIndex: msg.turnIndex,
          filePath: msg.filePath,
          action: msg.action,
        });
        if (!result.ok) {
          if (result.message !== "Cancelled by user.") {
            this.deps.post({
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
        await this.deps.daemon.meta({
          session_id: msg.sessionId,
          action: msg.action,
          custom_title: msg.customTitle,
        });
        await this.postSessionsList({ type: "sessions/list", limit: 100 });
        break;
      }
      default:
        break;
    }
  }

  async openSession(
    sessionId: SessionId,
    turn?: number,
    requestId?: string,
  ): Promise<void> {
    const detail = await this.deps.daemon.getSession(sessionId, {
      turn,
      turn_limit: 50,
      max_chars: 200_000,
    });

    const list = await this.deps.daemon.listRecent({ limit: 100, include_hidden: true });
    const anchor = list.sessions.find((s) => s.session_id === sessionId);

    let filesChanged: string[] = [];
    try {
      const changes = await this.deps.daemon.getChanges({
        session_id: sessionId,
        format: "summary",
        max_chars: 500_000,
      });
      filesChanged = [
        ...new Set(changes.files.map((f) => f.file_path)),
      ].sort();
    } catch {
      /* optional for detail header */
    }

    const maxTurnIndex = detail.turns.reduce(
      (max, t) => (t.turn_index > max ? t.turn_index : max),
      -1,
    );
    const totalTurns = maxTurnIndex >= 0 ? maxTurnIndex + 1 : detail.turns.length;
    const lastModified = anchor?.last_modified;
    const provider = anchor?.provider ?? providerFromSessionId(sessionId);

    this.deps.post({
      type: "session/detail",
      requestId,
      sessionId: detail.session_id as SessionId,
      title: detail.title,
      turnsJson: JSON.stringify(detail.turns),
      truncated: detail.truncated,
      cwd: anchor?.cwd,
      provider,
      lastModified,
      startTime: lastModified,
      totalTurns,
      filesChanged,
      metaJson: JSON.stringify({
        cwd: anchor?.cwd,
        provider,
        startTime: lastModified,
        lastModified,
        totalTurns,
      }),
    });
  }

  private async sendDashboard(requestId?: string): Promise<void> {
    const usage = await this.deps.daemon.usage({ group_by: "day" });
    const payload = buildUsageDashboardPayload(usage);
    this.deps.post({
      type: "usage/dashboard",
      requestId,
      payloadJson: JSON.stringify(payload),
    });
  }
}

export type { PanelView } from "./parse-utils.js";