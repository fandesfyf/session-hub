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
  if (limits == null || typeof limits !== "object") {
    return undefined;
  }
  const root = limits as Record<string, unknown>;
  const nested = root.rate_limits;
  const target =
    nested != null && typeof nested === "object"
      ? (nested as Record<string, unknown>)
      : root;
  const primary = target.primary;
  if (primary != null && typeof primary === "object") {
    return primary as Record<string, unknown>;
  }
  return undefined;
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