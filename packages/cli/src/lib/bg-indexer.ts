import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  getDefaultProviders,
  indexSingleSessionFile,
  runIncrementalScan,
  type IncrementalScanSummary,
  type ProviderId,
  type ScanCursor,
  type SessionHubDatabase,
} from "@session-hub/core";

export type BgIndexerState = "idle" | "scanning" | "paused";
export type BgPauseReason = "high_load" | "manual_reindex";

export interface BgIndexerStatus {
  enabled: boolean;
  state: BgIndexerState;
  pause_reason?: BgPauseReason | undefined;
  scanned: number;
  total: number;
  indexed: number;
  load_ratio?: number | undefined;
  last_completed_at?: string | undefined;
}

export interface BackgroundIndexerOptions {
  /** Called when new session data is written (indexed files). */
  onDataWritten?: ((indexedCount: number) => void) | undefined;
  /** Enable automatic idle incremental scanning. */
  enabled?: boolean | undefined;
  /** Delay before first background scan after daemon startup (ms). */
  initialDelayMs?: number | undefined;
  /** Interval between idle incremental checks (ms). */
  intervalMs?: number | undefined;
  /** Interval to re-check load while paused (ms). */
  pauseRetryMs?: number | undefined;
  /** Pause when normalized 1m loadavg / cpuCount exceeds this value. */
  maxLoadRatio?: number | undefined;
  /** Optional provider root overrides (tests). */
  roots?: Partial<Record<ProviderId, string[]>> | undefined;
  /** Optional load reader override (tests). */
  getLoadRatio?: (() => number) | undefined;
}

function defaultLoadRatio(): number {
  const cpus = Math.max(1, os.cpus().length);
  const load1 = os.loadavg()[0] ?? 0;
  return load1 / cpus;
}

function envPositiveNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Cooperative, load-aware background incremental indexer for `shub serve`.
 *
 * - Only runs incremental scans (`full: false`); unchanged files are skipped via SQLite mtime/size/parser_version.
 * - Pauses cleanly between files when system load exceeds `maxLoadRatio` (or when preempted by manual `POST /reindex`).
 * - Resumes from the saved cursor on the next idle tick without re-statting already visited files in the pass.
 */
export class BackgroundIndexer {
  private readonly enabled: boolean;
  private readonly initialDelayMs: number;
  private readonly intervalMs: number;
  private readonly pauseRetryMs: number;
  private readonly maxLoadRatio: number;
  private readonly roots?: Partial<Record<ProviderId, string[]>>;
  private readonly getLoadRatio: () => number;

  private state: BgIndexerState = "idle";
  private pauseReason: BgPauseReason | undefined;
  private cursor: ScanCursor | undefined;
  private scanned = 0;
  private total = 0;
  private indexed = 0;
  private lastCompletedAt: string | undefined;

  private timer: ReturnType<typeof setTimeout> | undefined;
  private abortController: AbortController | undefined;
  private inFlight: Promise<void> | undefined;
  private pendingWatchRescan = false;
  private stopped = false;
  private manualActive = false;
  private readonly onDataWritten: ((indexedCount: number) => void) | undefined;
  private watchCleanup: (() => void) | undefined;
  private watchDebounceTimer: ReturnType<typeof setTimeout> | undefined;
  private dirtyFiles = new Map<string, ProviderId>();
  private needsFullWatchRescan = false;

  constructor(
    private readonly db: SessionHubDatabase,
    options: BackgroundIndexerOptions = {},
  ) {
    this.enabled = options.enabled ?? false;
    this.initialDelayMs =
      options.initialDelayMs ??
      envPositiveNumber("SESSION_HUB_BG_INITIAL_DELAY_MS", 3_000);
    this.intervalMs =
      options.intervalMs ??
      envPositiveNumber("SESSION_HUB_BG_INTERVAL_MS", 300_000);
    this.pauseRetryMs =
      options.pauseRetryMs ??
      envPositiveNumber("SESSION_HUB_BG_PAUSE_RETRY_MS", 10_000);
    this.maxLoadRatio =
      options.maxLoadRatio ??
      envPositiveNumber("SESSION_HUB_MAX_LOAD_RATIO", 0.75);
    this.roots = options.roots;
    this.getLoadRatio = options.getLoadRatio ?? defaultLoadRatio;
    this.onDataWritten = options.onDataWritten;
  }

  start(): void {
    if (!this.enabled || this.stopped) {
      return;
    }
    this.attachProviderWatchers();
    this.schedule(this.initialDelayMs);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.detachProviderWatchers();
    this.clearTimer();
    this.abortController?.abort();
    await this.inFlight;
  }

  getStatus(): BgIndexerStatus {
    const ratio = Number(this.getLoadRatio().toFixed(3));
    return {
      enabled: this.enabled,
      state: this.state,
      ...(this.pauseReason ? { pause_reason: this.pauseReason } : {}),
      scanned: this.scanned,
      total: this.total,
      indexed: this.indexed,
      load_ratio: ratio,
      ...(this.lastCompletedAt ? { last_completed_at: this.lastCompletedAt } : {}),
    };
  }

  /** Preempt any in-flight background scan before a user-triggered POST /reindex. */
  async preemptForManual(): Promise<void> {
    this.manualActive = true;
    this.clearTimer();
    if (this.inFlight) {
      this.pauseReason = "manual_reindex";
      this.abortController?.abort();
      await this.inFlight;
    }
  }

  /** Resume normal idle scheduling after a user-triggered POST /reindex finishes. */
  resumeAfterManual(): void {
    this.manualActive = false;
    this.cursor = undefined;
    this.pauseReason = undefined;
    this.state = "idle";
    this.lastCompletedAt = new Date().toISOString();
    if (this.enabled && !this.stopped) {
      this.schedule(this.intervalMs);
    }
  }

  /** Trigger one tick immediately (useful in tests or manual nudge). */
  async runOnce(): Promise<IncrementalScanSummary | null> {
    if (this.stopped || this.manualActive || this.inFlight) {
      return null;
    }
    const resumeThreshold = this.maxLoadRatio * 0.85;
    const loadNow = this.getLoadRatio();
    const highThreshold = this.state === "paused" ? resumeThreshold : this.maxLoadRatio;
    if (loadNow > highThreshold) {
      this.state = "paused";
      this.pauseReason = "high_load";
      this.schedule(this.pauseRetryMs);
      return null;
    }

    let summary: IncrementalScanSummary | null = null;
    const ac = new AbortController();
    this.abortController = ac;
    this.state = "scanning";
    this.pauseReason = undefined;

    const task = (async () => {
      try {
        summary = await runIncrementalScan(this.db, {
          full: false,
          roots: this.roots,
          signal: ac.signal,
          resumeCursor: this.cursor,
          yieldEvery: 5,
          shouldPause: () => {
            if (this.stopped || this.manualActive) {
              return true;
            }
            if (this.getLoadRatio() > this.maxLoadRatio) {
              this.pauseReason = "high_load";
              return true;
            }
            return false;
          },
          onProgress: (p) => {
            this.scanned = p.scanned;
            this.total = p.total;
            this.indexed = p.indexed;
          },
        });

        this.scanned = summary.scanned;
        this.indexed = summary.indexed;
        if (summary.indexed > 0) {
          this.onDataWritten?.(summary.indexed);
        }
        if (summary.paused) {
          this.cursor = summary.nextCursor;
          this.state = "paused";
          if (!this.pauseReason) {
            this.pauseReason = this.manualActive ? "manual_reindex" : "high_load";
          }
          if (!this.stopped && !this.manualActive) {
            this.schedule(this.pauseRetryMs);
          }
        } else {
          this.cursor = undefined;
          this.pauseReason = undefined;
          this.state = "idle";
          this.lastCompletedAt = new Date().toISOString();
          if (!this.stopped && !this.manualActive) {
            this.schedule(this.intervalMs);
          }
        }
      } catch {
        // Keep daemon alive; retry on next idle tick.
        this.state = "idle";
        this.pauseReason = undefined;
        if (!this.stopped && !this.manualActive) {
          this.schedule(this.intervalMs);
        }
      } finally {
        this.abortController = undefined;
        this.inFlight = undefined;
        if (this.pendingWatchRescan && !this.stopped && !this.manualActive) {
          this.pendingWatchRescan = false;
          if (this.dirtyFiles.size > 0 && !this.needsFullWatchRescan) {
            void this.flushDirtyFiles();
          } else {
            this.needsFullWatchRescan = false;
            this.schedule(500);
          }
        }
      }
    })();

    this.inFlight = task;
    await task;
    return summary;
  }

  private schedule(delayMs: number): void {
    if (!this.enabled || this.stopped) {
      return;
    }
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.runOnce();
    }, delayMs);
    this.timer.unref?.();
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  private providerWatchRoots(): Array<{ providerId: ProviderId; root: string }> {
    const out: Array<{ providerId: ProviderId; root: string }> = [];
    const seen = new Set<string>();
    const adapters = getDefaultProviders();
    for (const adapter of adapters) {
      const override = this.roots?.[adapter.id];
      const roots = override?.length ? override : defaultRootsForAdapter(adapter.id);
      for (const root of roots) {
        if (root && !seen.has(`${adapter.id}:${root}`)) {
          seen.add(`${adapter.id}:${root}`);
          out.push({ providerId: adapter.id, root });
        }
      }
    }
    return out;
  }

  private async flushDirtyFiles(): Promise<void> {
    if (this.stopped || this.manualActive || this.inFlight) {
      return;
    }
    if (this.needsFullWatchRescan) {
      this.needsFullWatchRescan = false;
      this.dirtyFiles.clear();
      this.schedule(500);
      return;
    }
    if (this.dirtyFiles.size === 0) {
      return;
    }
    const batch = [...this.dirtyFiles.entries()];
    this.dirtyFiles.clear();
    let indexedNow = 0;
    for (const [filePath, providerId] of batch) {
      if (this.stopped || this.manualActive) {
        return;
      }
      const res = await indexSingleSessionFile(this.db, providerId, filePath);
      if (res === "indexed") {
        indexedNow += 1;
      }
    }
    if (indexedNow > 0) {
      this.indexed += indexedNow;
      this.lastCompletedAt = new Date().toISOString();
      this.onDataWritten?.(indexedNow);
    }
  }

  private onWatchEvent(
    providerId: ProviderId,
    root: string,
    filename?: string | Buffer | null,
  ): void {
    if (this.stopped || this.manualActive) {
      return;
    }
    if (filename) {
      const rel = String(filename).replace(/\\/g, "/");
      // Ignore noisy non-transcript subdirs under ~/.cursor/projects (mcps, terminals, assets, staging).
      if (
        /(^|\/)(mcps|terminals|assets)(\/|$)/.test(rel) ||
        rel.includes("~staging") ||
        /\.(tmp|lock)$/i.test(rel)
      ) {
        return;
      }
      if (/\.(jsonl|pb|txt)$/i.test(rel)) {
        this.dirtyFiles.set(path.resolve(root, String(filename)), providerId);
      } else {
        return;
      }
    } else {
      this.needsFullWatchRescan = true;
    }
    if (this.inFlight) {
      this.pendingWatchRescan = true;
      return;
    }
    if (this.watchDebounceTimer) {
      clearTimeout(this.watchDebounceTimer);
    }
    this.watchDebounceTimer = setTimeout(() => {
      this.watchDebounceTimer = undefined;
      if (this.stopped || this.manualActive || this.inFlight) {
        return;
      }
      if (this.dirtyFiles.size > 0 && !this.needsFullWatchRescan) {
        void this.flushDirtyFiles();
        return;
      }
      this.needsFullWatchRescan = false;
      const delay =
        this.state === "paused" ? Math.min(this.pauseRetryMs, 3_000) : 500;
      this.schedule(delay);
    }, 2_000);
    this.watchDebounceTimer.unref?.();
  }

  private attachProviderWatchers(): void {
    if (this.watchCleanup) {
      return;
    }
    const watchers: fs.FSWatcher[] = [];
    for (const { providerId, root } of this.providerWatchRoots()) {
      if (!fs.existsSync(root)) {
        continue;
      }
      try {
        const w = fs.watch(root, { recursive: true }, (_ev, filename) =>
          this.onWatchEvent(providerId, root, filename),
        );
        // Transient ENOENT (e.g. MCP staging dirs removed mid-scan) must not crash the daemon.
        w.on("error", () => {});
        watchers.push(w);
      } catch {
        try {
          const w = fs.watch(root, (_ev, filename) =>
            this.onWatchEvent(providerId, root, filename),
          );
          w.on("error", () => {});
          watchers.push(w);
        } catch {
          /* ignore unreadable roots */
        }
      }
    }
    this.watchCleanup = () => {
      if (this.watchDebounceTimer) {
        clearTimeout(this.watchDebounceTimer);
        this.watchDebounceTimer = undefined;
      }
      for (const w of watchers) {
        w.close();
      }
    };
  }

  private detachProviderWatchers(): void {
    this.watchCleanup?.();
    this.watchCleanup = undefined;
  }
}

/** Provider default roots for fs.watch (aligned with `doctor.ts`; tests override via indexer roots). */
function defaultRootsForAdapter(id: ProviderId): string[] {
  const home = os.homedir();
  switch (id) {
    case "cursor":
      return [path.join(home, ".cursor", "projects")];
    case "codex":
      return [path.join(home, ".codex", "sessions")];
    case "claude":
      return [path.join(home, ".claude", "projects")];
    case "antigravity":
      return [
        path.join(home, ".gemini", "antigravity", "brain"),
        path.join(home, ".gemini", "antigravity-cli", "brain"),
      ];
    case "grok":
      return [path.join(home, ".grok", "sessions")];
    default:
      return [];
  }
}
