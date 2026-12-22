import * as vscode from "vscode";
import type { ProviderId, SearchSessionsOutput, SessionId } from "@session-hub/core";

type WireSessionAnchor = SearchSessionsOutput["sessions"][number];

import type { DaemonClient } from "../daemon-client.js";
import { SessionMetaStore } from "../session-meta-store.js";

export type SessionsTreeNode =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "project"; cwd: string; label: string; isCurrent: boolean }
  | { kind: "session"; session: WireSessionAnchor };

export interface SessionsTreeFilters {
  tool?: ProviderId | undefined;
  keyword?: string | undefined;
}

export class SessionsTreeProvider
  implements vscode.TreeDataProvider<SessionsTreeNode>
{
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  private roots: SessionsTreeNode[] = [{ kind: "loading" }];
  private sessionsByCwd = new Map<string, WireSessionAnchor[]>();
  filters: SessionsTreeFilters = {};

  constructor(
    private readonly daemon: DaemonClient,
    private readonly metaStore: SessionMetaStore,
  ) {}

  refresh(): void {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      await this.daemon.ensureStarted();
      const res = await this.daemon.listRecent({
        limit: 100,
        include_hidden: true,
        tool: this.filters.tool,
      });
      let sessions = res.sessions;
      const kw = this.filters.keyword?.trim().toLowerCase();
      if (kw) {
        sessions = sessions.filter(
          (s) =>
            s.title.toLowerCase().includes(kw) ||
            s.session_id.toLowerCase().includes(kw) ||
            (s.cwd?.toLowerCase().includes(kw) ?? false),
        );
      }
      const workspacePaths = (vscode.workspace.workspaceFolders ?? []).map((f) =>
        normalizePath(f.uri.fsPath),
      );
      const byCwd = new Map<string, WireSessionAnchor[]>();
      for (const s of sessions) {
        const key = s.cwd ? normalizePath(s.cwd) : "(no cwd)";
        const list = byCwd.get(key) ?? [];
        list.push(s);
        byCwd.set(key, list);
      }
      const groups = [...byCwd.entries()].sort(([a], [b]) => {
        const aCur = workspacePaths.some((w) => pathsOverlap(w, a));
        const bCur = workspacePaths.some((w) => pathsOverlap(w, b));
        if (aCur !== bCur) {
          return aCur ? -1 : 1;
        }
        return a.localeCompare(b);
      });
      const projectNodes: SessionsTreeNode[] = [];
      this.sessionsByCwd = new Map();
      for (const [cwd, list] of groups) {
        const isCurrent = workspacePaths.some((w) => pathsOverlap(w, cwd));
        projectNodes.push({
          kind: "project",
          cwd,
          label: cwd === "(no cwd)" ? "Unknown project" : pathBasename(cwd),
          isCurrent,
        });
        this.sessionsByCwd.set(cwd, list);
      }
      this.roots =
        projectNodes.length > 0
          ? projectNodes
          : [{ kind: "error", message: "No sessions" }];
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.roots = [{ kind: "error", message: msg }];
    }
    this._onDidChange.fire();
  }

  getTreeItem(element: SessionsTreeNode): vscode.TreeItem {
    if (element.kind === "loading") {
      return { label: "Loading…", collapsibleState: vscode.TreeItemCollapsibleState.None };
    }
    if (element.kind === "error") {
      return {
        label: element.message,
        collapsibleState: vscode.TreeItemCollapsibleState.None,
        iconPath: new vscode.ThemeIcon("error"),
      };
    }
    if (element.kind === "project") {
      const prefix = element.isCurrent ? "$(star-full) " : "";
      const item = new vscode.TreeItem(
        `${prefix}${element.label}`,
        vscode.TreeItemCollapsibleState.Expanded,
      );
      item.description = element.cwd === "(no cwd)" ? undefined : element.cwd;
      item.contextValue = "sessionHub.project";
      return item;
    }
    const meta = this.metaStore.get(element.session.session_id as SessionId);
    const flags: string[] = [];
    if (meta.pinned) {
      flags.push("📌");
    }
    if (meta.hidden) {
      flags.push("🙈");
    }
    const item = new vscode.TreeItem(
      `${flags.length ? `${flags.join("")} ` : ""}${element.session.title}`,
      vscode.TreeItemCollapsibleState.None,
    );
    item.description = `${element.session.provider} · ${formatRelative(element.session.last_modified)}`;
    item.tooltip = element.session.session_id;
    item.contextValue = "sessionHub.session";
    item.command = {
      command: "session-hub.openSession",
      title: "Open Session",
      arguments: [element.session.session_id],
    };
    item.iconPath = providerIcon(element.session.provider);
    return item;
  }

  getChildren(element?: SessionsTreeNode): SessionsTreeNode[] {
    if (!element) {
      return this.roots;
    }
    if (element.kind !== "project") {
      return [];
    }
    const list = this.sessionsByCwd.get(element.cwd) ?? [];
    return list.map((session) => ({ kind: "session" as const, session }));
  }

  getParent(element: SessionsTreeNode): SessionsTreeNode | undefined {
    if (element.kind !== "session") {
      return undefined;
    }
    const cwd = element.session.cwd
      ? normalizePath(element.session.cwd)
      : "(no cwd)";
    return this.roots.find(
      (n): n is SessionsTreeNode & { kind: "project" } =>
        n.kind === "project" && n.cwd === cwd,
    );
  }
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, "/").replace(/\/$/, "");
}

function pathsOverlap(workspace: string, sessionCwd: string): boolean {
  if (sessionCwd === "(no cwd)") {
    return false;
  }
  const w = normalizePath(workspace);
  const s = normalizePath(sessionCwd);
  return s === w || s.startsWith(`${w}/`) || w.startsWith(`${s}/`);
}

function pathBasename(p: string): string {
  const parts = p.split("/");
  return parts[parts.length - 1] ?? p;
}

function formatRelative(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) {
    return iso;
  }
  const diff = Date.now() - t;
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) {
    return `${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 48) {
    return `${hours}h ago`;
  }
  return new Date(t).toLocaleDateString();
}

function providerIcon(provider: ProviderId): vscode.ThemeIcon {
  switch (provider) {
    case "cursor":
      return new vscode.ThemeIcon("terminal");
    case "codex":
      return new vscode.ThemeIcon("robot");
    case "claude":
      return new vscode.ThemeIcon("comment");
    default:
      return new vscode.ThemeIcon("history");
  }
}