import * as vscode from "vscode";
import type { GetFileSessionsOutput } from "@session-hub/core";

import type { DaemonClient } from "../daemon-client.js";

type FileTimelineEntry = GetFileSessionsOutput["sessions"][number];

export type TimelineTreeNode =
  | { kind: "loading" }
  | { kind: "idle"; message: string }
  | { kind: "file"; path: string }
  | { kind: "session"; entry: FileTimelineEntry }
  | { kind: "turn"; sessionId: string; title: string; turnIndex: number };

export class TimelineTreeProvider
  implements vscode.TreeDataProvider<TimelineTreeNode>
{
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  private roots: TimelineTreeNode[] = [
    { kind: "idle", message: "Open a file to see AI timeline" },
  ];
  private turnsBySession = new Map<string, number[]>();
  private activeFile: string | undefined;

  constructor(private readonly daemon: DaemonClient) {}

  setActiveFile(fsPath: string | undefined): void {
    this.activeFile = fsPath;
    void this.loadForFile(fsPath);
  }

  refresh(): void {
    void this.loadForFile(this.activeFile);
  }

  private async loadForFile(fsPath: string | undefined): Promise<void> {
    if (!fsPath) {
      this.roots = [{ kind: "idle", message: "Open a file to see AI timeline" }];
      this.turnsBySession.clear();
      this._onDidChange.fire();
      return;
    }
    this.roots = [{ kind: "loading" }];
    this._onDidChange.fire();
    try {
      const data = await this.daemon.fileTimeline({ file: fsPath, limit: 50 });
      this.turnsBySession.clear();
      const sessionNodes: TimelineTreeNode[] = data.sessions.map((entry) => {
        if (entry.turn_indices?.length) {
          this.turnsBySession.set(entry.session_id, entry.turn_indices);
        }
        return { kind: "session", entry };
      });
      this.roots = [{ kind: "file", path: data.file_query }, ...sessionNodes];
      if (sessionNodes.length === 0) {
        this.roots = [
          { kind: "file", path: data.file_query },
          { kind: "idle", message: "No AI sessions modified this file" },
        ];
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.roots = [
        { kind: "file", path: fsPath },
        { kind: "idle", message: msg },
      ];
    }
    this._onDidChange.fire();
  }

  getTreeItem(element: TimelineTreeNode): vscode.TreeItem {
    switch (element.kind) {
      case "loading":
        return new vscode.TreeItem("Loading…", vscode.TreeItemCollapsibleState.None);
      case "idle":
        return new vscode.TreeItem(
          element.message,
          vscode.TreeItemCollapsibleState.None,
        );
      case "file":
        return new vscode.TreeItem(
          `$(file) ${basename(element.path)}`,
          vscode.TreeItemCollapsibleState.Expanded,
        );
      case "session": {
        const turns = element.entry.turn_indices?.length ?? element.entry.change_count;
        const item = new vscode.TreeItem(
          element.entry.title,
          turns > 0
            ? vscode.TreeItemCollapsibleState.Collapsed
            : vscode.TreeItemCollapsibleState.None,
        );
        item.description = `${element.entry.provider} · ${turns} change(s)`;
        item.tooltip = element.entry.session_id;
        item.contextValue = "sessionHub.timelineSession";
        item.command = {
          command: "session-hub.openSession",
          title: "Open Session",
          arguments: [element.entry.session_id],
        };
        return item;
      }
      case "turn": {
        const item = new vscode.TreeItem(
          `Turn ${element.turnIndex}`,
          vscode.TreeItemCollapsibleState.None,
        );
        item.command = {
          command: "session-hub.openSession",
          title: "Open Session at Turn",
          arguments: [element.sessionId, element.turnIndex],
        };
        return item;
      }
      default:
        return new vscode.TreeItem("?", vscode.TreeItemCollapsibleState.None);
    }
  }

  getChildren(element?: TimelineTreeNode): TimelineTreeNode[] {
    if (!element) {
      return this.roots;
    }
    if (element.kind === "file") {
      return this.roots.filter((n) => n.kind !== "file");
    }
    if (element.kind === "session") {
      const indices =
        this.turnsBySession.get(element.entry.session_id) ??
        Array.from({ length: Math.min(element.entry.change_count, 20) }, (_, i) => i);
      return indices.map((turnIndex) => ({
        kind: "turn" as const,
        sessionId: element.entry.session_id,
        title: element.entry.title,
        turnIndex,
      }));
    }
    return [];
  }
}

function basename(p: string): string {
  const parts = p.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] ?? p;
}