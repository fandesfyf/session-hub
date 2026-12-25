import type { QuotaWindowSnapshot } from "./quota-fetch-types.js";
import {
  quotaResetsAtFromRateLimits,
  windowSnapshotFromRateLimitEntry,
} from "./quota-from-raw.js";

export type CodexRateLimitsPayload = Record<string, unknown>;

/** Build dashboard/API windows from Codex `rate_limits` (indexed JSONL or wham). */
export function windowsFromCodexRateLimits(
  limits: unknown,
  recordedAt: string,
): QuotaWindowSnapshot[] {
  const windows: QuotaWindowSnapshot[] = [];
  const primary = windowSnapshotFromRateLimitEntry(
    limits,
    "primary",
    "主窗口",
    recordedAt,
  );
  if (primary) {
    windows.push(primary);
  }
  const secondary = windowSnapshotFromRateLimitEntry(
    limits,
    "secondary",
    "次窗口",
    recordedAt,
  );
  if (secondary) {
    windows.push(secondary);
  }
  return windows;
}

export function codexRateLimitsHasUsableWindow(limits: unknown): boolean {
  return windowsFromCodexRateLimits(limits, new Date().toISOString()).some(
    (w) => w.usedPct !== undefined || w.resetsAt != null,
  );
}

/** Prefer nested `rate_limits` wrapper when present. */
export function unwrapCodexRateLimits(raw: unknown): CodexRateLimitsPayload | undefined {
  if (raw == null || typeof raw !== "object") {
    return undefined;
  }
  const root = raw as Record<string, unknown>;
  const nested = root.rate_limits;
  if (nested != null && typeof nested === "object") {
    return nested as CodexRateLimitsPayload;
  }
  if (root.primary != null || root.secondary != null || root.limit_id != null) {
    return root;
  }
  return undefined;
}

export function providerResultFromCodexRateLimits(options: {
  limits: unknown;
  recordedAt: string;
  message: string;
  planLabel?: string;
}): {
  windows: QuotaWindowSnapshot[];
  usedPct?: number;
  resetsAt?: string;
} {
  const windows = windowsFromCodexRateLimits(options.limits, options.recordedAt);
  const usedPct = windows[0]?.usedPct;
  const resetsAt =
    windows[0]?.resetsAt ??
    quotaResetsAtFromRateLimits(options.limits, options.recordedAt);
  return {
    windows,
    ...(usedPct !== undefined ? { usedPct } : {}),
    ...(resetsAt ? { resetsAt } : {}),
  };
}