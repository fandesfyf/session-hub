import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  type SessionId,
  type UiFromWebviewMessage,
  type WebviewToUiMessage,
  versionsMismatch,
} from "@session-hub/core";

import * as vscode from "vscode";

import type { DaemonClient } from "../daemon-client.js";
import { debugLog } from "../logger.js";
import { runShubCli } from "../lib/shub-cli.js";
import type { SessionMetaStore } from "../session-meta-store.js";
import { runApplyWithConfirmation } from "./apply-change.js";
import type { WebviewShellMode } from "./html.js";
import {
  hostArchiveSession,
  hostCopyText,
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
import { getExtensionBuildMeta } from "../ext-build-meta.js";
import {
  installShubWithProgress,
  uninstallShubWithProgress,
} from "../lib/shub-install-prompt.js";
import { resolveShub } from "../lib/shub-cli.js";
import { inspectShubChannel } from "./shub-channel.js";
import {
  collectSetupStatus,
  removeSessionHubMcp,
  removeSessionHubSkill,
  type SetupStatusPayload,
  type SetupVersionInfo,
} from "./setup-status.js";
import { fetchUsageDashboardPayload } from "./fetch-usage-dashboard.js";
import {
  collectAgentOpenPaths,
  isPathUnderRoots,
  scanAgentConfigs,
  type AgentsScanPayload,
} from "./agent-config.js";
import { readQuotaFetchConfig, updateQuotaFetchConfig } from "./quota-config.js";

export type SessionListFacetsPayload = {
  totalSessions: number;
  byProvider: Record<string, { count: number; models: Record<string, number> }>;
  byProject?: Array<{ key: string; path: string; count: number }>;
};

export type SessionsListHostMessage = {
  type: "sessions/list";
  sessions: EnrichedSessionRow[];
  possiblyStale?: boolean;
  requestId?: string;
  currentWorkspace?: string;
  totalCount?: number;
  facets?: SessionListFacetsPayload;
  append?: boolean;
  hasMore?: boolean;
  nextOffset?: number;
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
  | { type: "ui/toast"; requestId?: string; message: string }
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
      locale?: string;
    }
  | {
      type: "index/status";
      requestId?: string;
      state: "idle" | "scanning" | "paused";
      pauseReason?: "high_load" | "manual_reindex";
      scanned: number;
      total: number;
      indexed: number;
      loadRatio?: number;
    }
  | { type: "host/refresh"; requestId?: string }
  | {
      type: "agents/data";
      requestId?: string;
      payload: AgentsScanPayload;
    }
  | {
      type: "settings/quota";
      requestId?: string;
      payloadJson: string;
    }
  | {
      type: "search/preview-results";
      requestId?: string;
      query: string;
      sessions: EnrichedSessionRow[];
    };

export interface SessionHubMessageHostDeps {
  daemon: DaemonClient;
  context: vscode.ExtensionContext;
  metaStore: SessionMetaStore;
  mode: WebviewShellMode;
  post: (message: HostToWebviewMessage) => void;
}

function resolveSessionListLimit(explicit?: number): number {
  const cfg = vscode.workspace.getConfiguration("sessionHub");
  const pageSize = cfg.get<number>("sessionList.pageSize", 0);
  const fromCfg = pageSize === 0 ? 10_000 : Math.min(Math.max(pageSize, 50), 10_000);
  if (explicit === undefined) {
    return fromCfg;
  }
  return Math.min(Math.max(explicit, 1), 10_000);
}

function summarizeInstallMcpOutput(output: string): string {
  try {
    const parsed = JSON.parse(output.trim()) as {
      results?: Array<{ target: string; changed: boolean }>;
    };
    const results = parsed.results ?? [];
    if (results.length === 0) {
      return "MCP 安装完成";
    }
    const changed = results.filter((r) => r.changed);
    if (changed.length === 0) {
      return "已安装且已是最新，无需重复安装";
    }
    return `MCP 已更新：${changed.map((r) => r.target).join(", ")}`;
  } catch {
    return "MCP 安装完成";
  }
}

function summarizeInstallSkillOutput(output: string): string {
  try {
    const parsed = JSON.parse(output.trim()) as {
      results?: Array<{ target: string; copied: boolean }>;
    };
    const results = parsed.results ?? [];
    if (results.length === 0) {
      return "Skill 安装完成";
    }
    const copied = results.filter((r) => r.copied);
    if (copied.length === 0) {
      return "Skill 已安装且已是最新，无需重复安装";
    }
    return `Skill 已更新：${copied.map((r) => r.target).join(", ")}`;
  } catch {
    return "Skill 安装完成";
  }
}

const INDEX_POLL_ACTIVE_MS = 1_500;
const INDEX_POLL_IDLE_MS = 15_000;
const QUOTA_REFRESH_TTL_MS = 5 * 60 * 1000;

export class SessionHubMessageHost {
  private indexPollTimer: ReturnType<typeof setTimeout> | undefined;
  private lastIndexerState: "idle" | "scanning" | "paused" | undefined;
  private lastBgIndexed = 0;
  private lastDataRevision: number | undefined;
  private agentOpenPaths = new Set<string>();
  private agentPathRoots: string[] = [];
  private lastQuotaRefreshMs = 0;
  private quotaRefreshInFlight: Promise<void> | undefined;

  constructor(private readonly deps: SessionHubMessageHostDeps) {}

  dispose(): void {
    if (this.indexPollTimer) {
      clearTimeout(this.indexPollTimer);
      this.indexPollTimer = undefined;
    }
  }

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

  private async postSetupStatus(requestId?: string): Promise<void> {
    const base = collectSetupStatus();
    const extension = getExtensionBuildMeta();
    const cfg = vscode.workspace.getConfiguration("sessionHub");
    const configuredPath = cfg.get<string>("shubPath") ?? "";
    const activePath = resolveShub(this.deps.context);
    const workspaceFolders =
      vscode.workspace.workspaceFolders?.map((f) => f.uri.fsPath) ?? [];
    const shubChannel = inspectShubChannel({
      configuredPath,
      activePath,
      workspaceFolders,
    });
    const versionInfo: SetupVersionInfo = {
      extension,
      daemon: null,
      daemonConnected: false,
      mismatch: false,
      shubChannel,
    };
    try {
      const health = await this.deps.daemon.health();
      versionInfo.daemonConnected = true;
      const daemon = {
        version: health.version,
        commit: health.commit,
        buildDate: health.build_date,
      };
      versionInfo.daemon = daemon;
      versionInfo.mismatch = versionsMismatch(extension, daemon);
    } catch {
      /* offline */
    }
    const status: SetupStatusPayload = { ...base, versionInfo };
    this.deps.post({
      type: "setup/status",
      requestId,
      status,
    });
  }

  private postAgentsScan(requestId?: string): void {
    const workspaceFolders =
      vscode.workspace.workspaceFolders?.map((f) => f.uri.fsPath) ?? [];
    const roots = [os.homedir(), ...workspaceFolders];
    let payload: AgentsScanPayload;
    try {
      payload = scanAgentConfigs({ workspaceFolders });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      debugLog(`agents/scan failed: ${message}`);
      payload = {
        skills: [],
        rules: [],
        mcp: [],
        scannedAt: new Date().toISOString(),
        workspaceFolders,
        scanError: message,
      };
    }
    this.agentPathRoots = roots;
    this.agentOpenPaths = collectAgentOpenPaths(payload);
    this.deps.post({
      type: "agents/data",
      requestId,
      payload,
    });
  }

  private async dispatchExtension(msg: UiExtensionMessage): Promise<void> {
    switch (msg.type) {
      case "setup/status":
        await this.postSetupStatus(msg.requestId);
        break;
      case "setup/install-mcp": {
        const { code, output } = await runShubCli(this.deps.context, [
          "install-mcp",
          "--target",
          msg.target,
          "--json",
        ]);
        if (code !== 0) {
          throw new Error(output || `install-mcp failed (${String(code)})`);
        }
        this.deps.post({
          type: "ui/toast",
          requestId: msg.requestId,
          message: summarizeInstallMcpOutput(output),
        });
        await this.postSetupStatus(msg.requestId);
        break;
      }
      case "setup/remove-mcp": {
        const res = removeSessionHubMcp(msg.target);
        this.deps.post({
          type: "ui/toast",
          requestId: msg.requestId,
          message: res.removed
            ? `已从 ${msg.target} 移除 session-hub MCP`
            : `${msg.target} 中未配置 session-hub MCP`,
        });
        await this.postSetupStatus(msg.requestId);
        break;
      }
      case "setup/install-skill": {
        const cliArgs = ["install-skill", "--target", msg.target];
        if (msg.skillId) {
          cliArgs.push("--skill", msg.skillId);
        }
        cliArgs.push("--json");
        const { code, output } = await runShubCli(this.deps.context, cliArgs);
        if (code !== 0) {
          throw new Error(output || `install-skill failed (${String(code)})`);
        }
        this.deps.post({
          type: "ui/toast",
          requestId: msg.requestId,
          message: summarizeInstallSkillOutput(output),
        });
        await this.postSetupStatus(msg.requestId);
        break;
      }
      case "setup/remove-skill": {
        const res = removeSessionHubSkill(msg.target, msg.skillId);
        this.deps.post({
          type: "ui/toast",
          requestId: msg.requestId,
          message: res.removed
            ? `已从 ${msg.target} 移除 skill ${msg.skillId}`
            : `${msg.target} 中未安装 skill ${msg.skillId}`,
        });
        await this.postSetupStatus(msg.requestId);
        break;
      }
      case "setup/install-all": {
        const mcpRes = await runShubCli(this.deps.context, [
          "install-mcp",
          "--target",
          "all",
          "--json",
        ]);
        if (mcpRes.code !== 0) {
          throw new Error(mcpRes.output || `install-mcp failed (${String(mcpRes.code)})`);
        }
        const skillRes = await runShubCli(this.deps.context, [
          "install-skill",
          "--target",
          "all",
          "--json",
        ]);
        if (skillRes.code !== 0) {
          throw new Error(skillRes.output || `install-skill failed (${String(skillRes.code)})`);
        }
        this.deps.post({
          type: "ui/toast",
          requestId: msg.requestId,
          message: `${summarizeInstallMcpOutput(mcpRes.output)}；${summarizeInstallSkillOutput(skillRes.output)}`,
        });
        await this.postSetupStatus(msg.requestId);
        break;
      }
      case "setup/switch-shub": {
        const cfg = vscode.workspace.getConfiguration("sessionHub");
        const configuredPath = cfg.get<string>("shubPath") ?? "";
        const activePath = resolveShub(this.deps.context);
        const workspaceFolders =
          vscode.workspace.workspaceFolders?.map((f) => f.uri.fsPath) ?? [];
        const info = inspectShubChannel({
          configuredPath,
          activePath,
          workspaceFolders,
        });
        let nextValue = "";
        let label = "自动检测";
        if (msg.mode === "dev") {
          if (!info.devAvailable || !info.devPath) {
            throw new Error(
              "未检测到已构建的工作区开发版 shub（请先打开 session-hub 仓库并执行 pnpm build）",
            );
          }
          nextValue = info.devPath;
          label = `开发版 (${nextValue})`;
        } else if (msg.mode === "release") {
          if (!info.releaseAvailable || !info.releasePath) {
            throw new Error(
              "未在 PATH 中检测到非仓库的 npm 发行版 shub（请先执行 npm install -g @session-hub/cli）",
            );
          }
          nextValue = info.releasePath;
          label = `发行版 (${nextValue})`;
        }
        const ok = await vscode.window.showWarningMessage(
          `将把 sessionHub.shubPath 切换为 ${label}，并重启后台守护进程。`,
          { modal: true },
          "确认切换",
        );
        if (ok !== "确认切换") {
          break;
        }
        await cfg.update("shubPath", nextValue, vscode.ConfigurationTarget.Global);
        await this.deps.daemon.restart();
        this.deps.post({
          type: "ready",
          daemonConnected: true,
          requestId: msg.requestId,
          mode: this.deps.mode,
          locale: vscode.env.language,
        });
        this.deps.post({
          type: "ui/toast",
          requestId: msg.requestId,
          message: `已切换 sessionHub.shubPath → ${label} 并重启守护进程`,
        });
        await this.postSetupStatus(msg.requestId);
        break;
      }
      case "daemon/update": {
        const extMeta = getExtensionBuildMeta();
        const ok = await installShubWithProgress(extMeta.version, async () => {
          await this.deps.daemon.restart();
        });
        this.deps.post({
          type: "ready",
          daemonConnected: ok,
          requestId: msg.requestId,
          mode: this.deps.mode,
          locale: vscode.env.language,
        });
        await this.postSetupStatus(msg.requestId);
        break;
      }
      case "daemon/uninstall": {
        const isZh = (vscode.env.language ?? "").toLowerCase().startsWith("zh");
        const confirmLabel = isZh ? "确认卸载" : "Uninstall";
        const ok = await vscode.window.showWarningMessage(
          isZh
            ? "确定停止后台服务并卸载全局 @session-hub/cli 与 @session-hub/mcp-server？本地历史索引会保留。"
            : "Stop the daemon and uninstall global @session-hub/cli & @session-hub/mcp-server? Local index data will be preserved.",
          { modal: true },
          confirmLabel,
        );
        if (ok !== confirmLabel) {
          break;
        }
        await uninstallShubWithProgress(async () => {
          await this.deps.daemon.stop();
        });
        this.deps.post({
          type: "ready",
          daemonConnected: false,
          requestId: msg.requestId,
          mode: this.deps.mode,
          locale: vscode.env.language,
        });
        await this.postSetupStatus(msg.requestId);
        break;
      }
      case "daemon/restart": {
        try {
          await this.deps.daemon.restart();
          this.deps.post({
            type: "ready",
            daemonConnected: true,
            requestId: msg.requestId,
            mode: this.deps.mode,
            locale: vscode.env.language,
          });
          void this.pollIndexStatus();
          this.deps.post({
            type: "ui/toast",
            requestId: msg.requestId,
            message: "已清理残留并重启后台守护进程",
          });
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          this.deps.post({
            type: "ready",
            daemonConnected: false,
            requestId: msg.requestId,
            mode: this.deps.mode,
            locale: vscode.env.language,
          });
          this.deps.post({
            type: "error",
            message: `重启守护进程失败：${message}`,
            requestId: msg.requestId,
          });
        }
        break;
      }
      case "daemon/reconnect": {
        try {
          await this.deps.daemon.reconnect();
          this.deps.post({
            type: "ready",
            daemonConnected: true,
            requestId: msg.requestId,
            mode: this.deps.mode,
            locale: vscode.env.language,
          });
          void this.pollIndexStatus();
          this.deps.post({
            type: "ui/toast",
            requestId: msg.requestId,
            message: "Session Hub 已重新连接",
          });
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          this.deps.post({
            type: "ready",
            daemonConnected: false,
            requestId: msg.requestId,
            mode: this.deps.mode,
            locale: vscode.env.language,
          });
          this.deps.post({
            type: "error",
            message: `重连失败：${message}`,
            requestId: msg.requestId,
          });
        }
        break;
      }
      case "panel/open":
        this.openMainPanel(msg.view, msg.sessionId, msg.turn);
        break;
      case "sessions/list":
        await this.postSessionsList(msg);
        break;
      case "usage/fetch":
        await this.sendDashboard(msg.requestId, msg.timeframe);
        void this.maybeRefreshQuota(false, msg.timeframe);
        break;
      case "quota/refresh":
        await this.maybeRefreshQuota(msg.force === true, undefined, msg.requestId);
        break;
      case "settings/quota/fetch":
        this.postQuotaSettings(msg.requestId);
        break;
      case "settings/quota/update": {
        const next = await updateQuotaFetchConfig(msg.patch);
        this.postQuotaSettings(msg.requestId, next);
        break;
      }
      case "host/copy-text": {
        const t0 = Date.now();
        try {
          await hostCopyText(msg.text, msg.label);
          debugLog(
            `host/copy-text ok ${Date.now() - t0}ms len=${msg.text.length}`,
          );
          this.deps.post({
            type: "ui/toast",
            requestId: msg.requestId,
            message: msg.label ? `${msg.label} 已复制` : "已复制到剪贴板",
          });
        } catch (e) {
          debugLog(
            `host/copy-text err ${Date.now() - t0}ms ${e instanceof Error ? e.message : String(e)}`,
          );
          throw e;
        }
        break;
      }
      case "changes/load": {
        const t0 = Date.now();
        try {
          const data = await this.deps.daemon.getChanges({
            session_id: msg.sessionId,
            file: msg.file,
            format: msg.format,
            max_chars: 500_000,
          });
          const payloadJson = JSON.stringify(data);
          debugLog(
            `changes/load ok id=${msg.sessionId} ${Date.now() - t0}ms files=${data.files.length} json=${payloadJson.length}`,
          );
          this.deps.post({
            type: "changes/detail",
            requestId: msg.requestId,
            sessionId: msg.sessionId,
            payloadJson,
          });
        } catch (e) {
          debugLog(
            `changes/load err id=${msg.sessionId} ${Date.now() - t0}ms ${e instanceof Error ? e.message : String(e)}`,
          );
          throw e;
        }
        break;
      }
      case "host/resume": {
        const t0 = Date.now();
        try {
          await hostResumeSession(msg.sessionId, msg.copyOnly === true, {
            cwd: msg.cwd,
          });
          debugLog(
            `host/resume ok id=${msg.sessionId} copyOnly=${msg.copyOnly === true} ${Date.now() - t0}ms`,
          );
        } catch (e) {
          debugLog(
            `host/resume err id=${msg.sessionId} ${Date.now() - t0}ms ${e instanceof Error ? e.message : String(e)}`,
          );
          throw e;
        }
        break;
      }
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
          await this.postSessionsList({ type: "sessions/list", limit: 10_000 });
        }
        break;
      }
      case "agents/scan":
        this.postAgentsScan(msg.requestId);
        break;
      case "search/preview": {
        const res = await this.deps.daemon.search({
          query: msg.query,
          mode: "quick",
          limit: msg.limit ?? 100,
        });
        this.deps.post({
          type: "search/preview-results",
          query: msg.query,
          sessions: enrichSessions(res.sessions, this.deps.metaStore),
          requestId: msg.requestId,
        });
        break;
      }
      case "host/open-file": {
        const resolved = path.resolve(msg.path);
        if (
          !this.agentOpenPaths.has(resolved) ||
          !isPathUnderRoots(resolved, this.agentPathRoots) ||
          !fs.existsSync(resolved)
        ) {
          this.deps.post({
            type: "ui/toast",
            requestId: msg.requestId,
            message: "无法打开该文件",
          });
          break;
        }
        await vscode.window.showTextDocument(vscode.Uri.file(resolved));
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
    const daemonLimit = resolveSessionListLimit(msg.limit);
    const offset = msg.offset ?? 0;
    let sessions;
    let possiblyStale = false;
    let daemonTotal: number | undefined;
    let daemonFacets: SessionListFacetsPayload | undefined;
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
        offset,
        include_hidden: msg.includeHidden === true,
      });
      sessions = res.sessions;
      possiblyStale = res.index_freshness.possibly_stale;
      daemonTotal = res.total_count;
      if (res.facets) {
        const byProvider: SessionListFacetsPayload["byProvider"] = {
          cursor: { count: 0, models: {} },
          codex: { count: 0, models: {} },
          claude: { count: 0, models: {} },
          antigravity: { count: 0, models: {} },
          grok: { count: 0, models: {} },
        };
        for (const [provider, stats] of Object.entries(res.facets.by_provider)) {
          if (provider in byProvider) {
            byProvider[provider as keyof typeof byProvider] = {
              count: stats.count,
              models: stats.models,
            };
          }
        }
        daemonFacets = {
          totalSessions: res.facets.total_sessions,
          byProvider,
          byProject: res.facets.by_project?.map((p) => ({
            key: p.key,
            path: p.path,
            count: p.count,
          })),
        };
      }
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
    let totalCount = daemonTotal ?? enriched.length;
    if (daemonTotal === undefined && !hasActiveListFilters(filters)) {
      try {
        const index = await this.deps.daemon.indexStatus();
        totalCount = index.session_count;
      } catch {
        totalCount = enriched.length;
      }
    }

    const currentWorkspace =
      vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

    let facetsPayload = daemonFacets;
    if (!facetsPayload) {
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
      facetsPayload = {
        totalSessions: totalCount,
        byProvider,
      };
    }

    this.deps.post({
      type: "sessions/list",
      sessions: enriched,
      possiblyStale,
      requestId: msg.requestId,
      currentWorkspace,
      totalCount,
      facets: facetsPayload,
      append: msg.append,
      hasMore: query ? undefined : offset + sessions.length < totalCount,
      nextOffset: query ? undefined : offset + sessions.length,
    });
    void this.pollIndexStatus();
  }

  private scheduleIndexPoll(delayMs: number): void {
    if (this.indexPollTimer) {
      clearTimeout(this.indexPollTimer);
    }
    this.indexPollTimer = setTimeout(() => {
      this.indexPollTimer = undefined;
      void this.pollIndexStatus();
    }, delayMs);
  }

  private postIndexStatus(bg: {
    state: "idle" | "scanning" | "paused";
    pause_reason?: "high_load" | "manual_reindex";
    scanned: number;
    total: number;
    indexed: number;
    load_ratio?: number;
  }): void {
    this.deps.post({
      type: "index/status",
      state: bg.state,
      pauseReason: bg.pause_reason,
      scanned: bg.scanned,
      total: bg.total,
      indexed: bg.indexed,
      loadRatio: bg.load_ratio,
    });
  }

  private async pollIndexStatus(): Promise<void> {
    try {
      const index = await this.deps.daemon.indexStatus();
      const bg = index.bg_indexer;
      if (!bg?.enabled) {
        this.deps.post({
          type: "index/status",
          state: "idle",
          scanned: 0,
          total: 0,
          indexed: 0,
        });
        this.scheduleIndexPoll(INDEX_POLL_IDLE_MS);
        return;
      }

      const prev = this.lastIndexerState;
      this.postIndexStatus(bg);
      const rev = index.data_revision;
      if (
        rev !== undefined &&
        this.lastDataRevision !== undefined &&
        rev > this.lastDataRevision
      ) {
        this.deps.post({ type: "host/refresh" });
      }
      if (rev !== undefined) {
        this.lastDataRevision = rev;
      }
      if (prev === "scanning" && bg.state === "idle" && bg.indexed > this.lastBgIndexed) {
        this.deps.post({ type: "host/refresh" });
      }
      this.lastIndexerState = bg.state;
      this.lastBgIndexed = bg.indexed;

      const active = bg.state === "scanning" || bg.state === "paused";
      this.scheduleIndexPoll(active ? INDEX_POLL_ACTIVE_MS : INDEX_POLL_IDLE_MS);
    } catch {
      this.scheduleIndexPoll(INDEX_POLL_IDLE_MS);
    }
  }

  private async dispatchOfficial(msg: UiFromWebviewMessage): Promise<void> {
    switch (msg.type) {
      case "init": {
        // Push local VS Code settings immediately so Settings never stalls on daemon startup.
        this.postQuotaSettings(msg.requestId);
        await this.postSetupStatus(msg.requestId);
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
          locale: vscode.env.language,
        });
        if (connected) {
          void this.pollIndexStatus();
        }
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
        debugLog(`session/open queued id=${sessionId} req=${msg.requestId ?? ""}`);
        // ponytail: don't block the webview message queue on slow GET /sessions (copy, changes/load must stay responsive).
        void this.openSession(sessionId, msg.turn, msg.requestId);
        break;
      }
      case "timeline/open": {
        const res = await this.deps.daemon.fileTimeline({
          file: msg.file,
          limit: msg.limit ?? 5_000,
        });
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
        await this.postSessionsList({
          type: "sessions/list",
          limit: resolveSessionListLimit(),
        });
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
    const t0 = Date.now();
    debugLog(`session/open start id=${sessionId} req=${requestId ?? ""}`);
    try {
      const tGet0 = Date.now();
      const detail = await this.deps.daemon.getSession(
        sessionId,
        {
          turn,
          turn_limit: 50,
          max_chars: 200_000,
        },
        { timeoutMs: 10_000 },
      );
      const getMs = Date.now() - tGet0;

      const m = detail.meta;
      const totalTurns =
        m?.total_turns ??
        (detail.turns.length > 0
          ? Math.max(...detail.turns.map((t) => t.turn_index)) + 1
          : detail.turns.length);
      const provider = m?.provider ?? providerFromSessionId(sessionId);
      const turnsJson = JSON.stringify(detail.turns);
      this.deps.post({
        type: "session/detail",
        requestId,
        sessionId: detail.session_id as SessionId,
        title: detail.title,
        turnsJson,
        truncated: detail.truncated,
        cwd: m?.cwd,
        provider,
        lastModified: m?.last_modified,
        startTime: m?.start_time ?? m?.last_modified,
        totalTurns,
        metaJson: JSON.stringify({
          cwd: m?.cwd,
          provider,
          startTime: m?.start_time,
          endTime: m?.end_time,
          lastModified: m?.last_modified,
          totalTurns,
          durationMs: m?.duration_ms,
          filesChanged: m?.files_changed,
          messageCount: m?.message_count,
          inputTokens: m?.input_tokens,
          outputTokens: m?.output_tokens,
          cacheReadTokens: m?.cache_read_tokens,
          cacheCreationTokens: m?.cache_creation_tokens,
          totalCost: m?.total_cost,
          modelsUsed: m?.models_used,
        }),
      });
      debugLog(
        `session/open ok id=${sessionId} get=${getMs}ms total=${Date.now() - t0}ms turns=${detail.turns.length} json=${turnsJson.length}`,
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      debugLog(
        `session/open err id=${sessionId} ${Date.now() - t0}ms ${message}`,
      );
      this.deps.post({
        type: "error",
        message: `加载会话失败：${message}`,
        code: e instanceof Error && "code" in e ? String((e as { code: string }).code) : undefined,
        requestId,
      });
    }
  }

  private postQuotaSettings(
    requestId?: string,
    config = readQuotaFetchConfig(),
  ): void {
    this.deps.post({
      type: "settings/quota",
      requestId,
      payloadJson: JSON.stringify(config),
    });
  }

  private async maybeRefreshQuota(
    force: boolean,
    timeframe?: "7d" | "30d" | "all",
    requestId?: string,
  ): Promise<void> {
    const config = readQuotaFetchConfig();
    if (!config.enabled) {
      return;
    }
    const now = Date.now();
    if (!force && now - this.lastQuotaRefreshMs < QUOTA_REFRESH_TTL_MS) {
      return;
    }
    if (this.quotaRefreshInFlight) {
      if (!force) {
        return;
      }
      await this.quotaRefreshInFlight.catch(() => undefined);
    }
    this.lastQuotaRefreshMs = now;
    const run = (async () => {
      try {
        await this.deps.daemon.quotaRefresh({ config });
        await this.sendDashboard(requestId, timeframe);
      } catch (e) {
        debugLog(
          `quota/refresh err ${e instanceof Error ? e.message : String(e)}`,
        );
      } finally {
        this.quotaRefreshInFlight = undefined;
      }
    })();
    this.quotaRefreshInFlight = run;
    if (force) {
      await run;
    }
  }

  private async sendDashboard(
    requestId?: string,
    timeframe?: "7d" | "30d" | "all",
  ): Promise<void> {
    const payload = await fetchUsageDashboardPayload(this.deps.daemon, timeframe);
    this.deps.post({
      type: "usage/dashboard",
      requestId,
      payloadJson: JSON.stringify(payload),
    });
  }
}

export type { PanelView } from "./parse-utils.js";