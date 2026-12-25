import type { QuotaWindowSnapshot } from "./quota-fetch-types.js";

function pctFromUsed(used: unknown): number | undefined {
  if (typeof used !== "number" || !Number.isFinite(used)) {
    return undefined;
  }
  if (used >= 0 && used <= 1) {
    return Math.round(used * 1000) / 10;
  }
  if (used >= 0 && used <= 100) {
    return Math.round(used * 10) / 10;
  }
  return undefined;
}

function remainingFromUsedPct(usedPct: number | undefined): number | undefined {
  if (usedPct === undefined) {
    return undefined;
  }
  return Math.min(100, Math.max(0, Math.round((100 - usedPct) * 10) / 10));
}

function parseResetsAt(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) {
    return undefined;
  }
  const t = Date.parse(raw);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

function windowMinutesFromSeconds(sec: unknown): number | undefined {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec <= 0) {
    return undefined;
  }
  return Math.round(sec / 60);
}

function rateLimitsRoot(limits: unknown): Record<string, unknown> | undefined {
  if (limits == null || typeof limits !== "object") {
    return undefined;
  }
  const root = limits as Record<string, unknown>;
  const nested = root.rate_limits;
  if (nested != null && typeof nested === "object") {
    return nested as Record<string, unknown>;
  }
  if (root.primary != null || root.secondary != null || root.limit_id != null) {
    return root;
  }
  return undefined;
}

/** Extract Codex `rate_limits` fields when `used_pct` was not persisted. */
export function quotaUsedPctFromRawJson(rawJson: string): number | undefined {
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    return quotaUsedPctFromRateLimits(parsed);
  } catch {
    return undefined;
  }
}

export function quotaUsedPctFromRateLimits(limits: unknown): number | undefined {
  const primary = primaryWindowFromRateLimits(limits);
  if (!primary) {
    return undefined;
  }
  const used = primary.used_percent ?? primary.usedPercent;
  if (typeof used === "number" && Number.isFinite(used)) {
    return used;
  }
  return undefined;
}

export function quotaResetsAtFromRawJson(
  rawJson: string,
  recordedAt: string,
): string | undefined {
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    return quotaResetsAtFromRateLimits(parsed, recordedAt);
  } catch {
    return undefined;
  }
}

function primaryWindowFromRateLimits(
  limits: unknown,
): Record<string, unknown> | undefined {
  const target = rateLimitsRoot(limits);
  if (!target) {
    return undefined;
  }
  const primary = target.primary;
  if (primary != null && typeof primary === "object") {
    return primary as Record<string, unknown>;
  }
  return undefined;
}

function windowObjectFromRateLimits(
  limits: unknown,
  key: "primary" | "secondary",
): Record<string, unknown> | undefined {
  const target = rateLimitsRoot(limits);
  if (!target) {
    return undefined;
  }
  const w = target[key];
  if (w != null && typeof w === "object") {
    return w as Record<string, unknown>;
  }
  return undefined;
}

export function windowSnapshotFromRateLimitEntry(
  limits: unknown,
  key: "primary" | "secondary",
  label: string,
  recordedAt: string,
): QuotaWindowSnapshot | undefined {
  const w = windowObjectFromRateLimits(limits, key);
  if (!w) {
    return undefined;
  }
  const usedPct =
    pctFromUsed(w.used_percent) ??
    pctFromUsed(w.usedPercent) ??
    pctFromUsed(w.utilization);
  let resetsAt =
    parseResetsAt(w.resets_at) ??
    parseResetsAt(w.resetsAt) ??
    parseResetsAt(w.reset_at);
  if (!resetsAt) {
    resetsAt = quotaResetsAtFromRateLimits({ primary: w }, recordedAt);
  }
  const windowMinutes =
    windowMinutesFromSeconds(w.limit_window_seconds) ??
    (typeof w.windowDurationMins === "number" ? w.windowDurationMins : undefined);
  if (usedPct === undefined && !resetsAt) {
    return undefined;
  }
  return {
    id: key,
    label,
    ...(usedPct !== undefined
      ? { usedPct, remainingPct: remainingFromUsedPct(usedPct) }
      : {}),
    ...(resetsAt ? { resetsAt } : {}),
    ...(windowMinutes !== undefined ? { windowMinutes } : {}),
  };
}

export function quotaResetsAtFromRateLimits(
  limits: unknown,
  recordedAt: string,
): string | undefined {
  const primary = primaryWindowFromRateLimits(limits);
  if (!primary) {
    return undefined;
  }
  const resetsAt = primary.resets_at ?? primary.resetsAt;
  if (typeof resetsAt === "string" && resetsAt.trim()) {
    const t = Date.parse(resetsAt);
    if (Number.isFinite(t)) {
      return new Date(t).toISOString();
    }
  }
  const resetsIn = primary.resets_in_seconds ?? primary.resetsInSeconds;
  if (typeof resetsIn === "number" && Number.isFinite(resetsIn) && resetsIn > 0) {
    const base = Date.parse(recordedAt);
    if (Number.isFinite(base)) {
      return new Date(base + resetsIn * 1000).toISOString();
    }
  }
  return undefined;
}