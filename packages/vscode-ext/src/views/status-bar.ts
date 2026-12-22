import * as vscode from "vscode";

import type { DaemonClient } from "../daemon-client.js";

export class SessionHubStatusBar {
  private readonly item: vscode.StatusBarItem;
  private pollTimer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly daemon: DaemonClient,
    private readonly onOpenDashboard: () => void,
  ) {
    this.item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100,
    );
    this.item.command = "session-hub.openDashboard";
    this.item.tooltip = "Session Hub — click to open dashboard";
  }

  show(): void {
    this.item.show();
    void this.refresh();
  }

  dispose(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
    this.item.dispose();
  }

  startAutoRefresh(intervalMs: number): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
    this.pollTimer = setInterval(() => void this.refresh(), intervalMs);
  }

  async refresh(): Promise<void> {
    try {
      const [index, usage] = await Promise.all([
        this.daemon.indexStatus(),
        this.daemon.usage({ group_by: "day" }),
      ]);
      const codexQuota = usage.quota_snapshots?.find((q) => q.provider === "codex");
      let quotaLabel = "";
      if (codexQuota?.used_pct !== undefined) {
        quotaLabel = ` · Codex ${Math.round(codexQuota.used_pct)}%`;
      }
      const stale = index.index_freshness.possibly_stale ? " ⚠" : "";
      this.item.text = `$(database) ${index.session_count} sessions${quotaLabel}${stale}`;
      this.item.backgroundColor = index.index_freshness.possibly_stale
        ? new vscode.ThemeColor("statusBarItem.warningBackground")
        : undefined;
    } catch {
      this.item.text = "$(warning) Session Hub offline";
      this.item.backgroundColor = new vscode.ThemeColor(
        "statusBarItem.errorBackground",
      );
    }
  }

  openDashboard(): void {
    this.onOpenDashboard();
  }
}