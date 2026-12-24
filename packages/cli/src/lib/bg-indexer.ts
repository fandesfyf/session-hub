import os from "node:os";

import {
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
  private stopped = false;
  private manualActive = false;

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
      envPositiveNumber("SESSION_HUB_BG_INTERVAL_MS", 60_000);
    this.pauseRetryMs =
      options.pauseRetryMs ??
      envPositiveNumber("SESSION_HUB_BG_PAUSE_RETRY_MS", 10_000);
    this.maxLoadRatio =
      options.maxLoadRatio ??
      envPositiveNumber("SESSION_HUB_MAX_LOAD_RATIO", 0.75);
    this.roots = options.roots;
    this.getLoadRatio = options.getLoadRatio ?? defaultLoadRatio;
  }

  start(): void {
    if (!this.enabled || this.stopped) {
      return;
    }
    this.schedule(this.initialDelayMs);
  }

  async stop(): Promise<void> {
    this.stopped = true;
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
          yieldEvery: 25,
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
}
