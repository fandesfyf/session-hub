import type { QuotaWindowSnapshot } from "./quota-fetch-types.js";

function pctFromUtilization(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return undefined;
  }
  if (raw >= 0 && raw <= 1) {
    return Math.round(raw * 1000) / 10;
  }
  if (raw >= 0 && raw <= 100) {
    return Math.round(raw * 10) / 10;
  }
  return undefined;
}

function parseResetsAt(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) {
    return undefined;
  }
  const t = Date.parse(raw);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

function windowFromBlock(
  id: string,
  label: string,
  block: Record<string, unknown> | undefined,
  minutes?: number,
): QuotaWindowSnapshot | undefined {
  if (!block) {
    return undefined;
  }
  const usedPct =
    pctFromUtilization(block.utilization) ??
    pctFromUtilization(block.used_percent) ??
    pctFromUtilization(block.usedPercent);
  const resetsAt =
    parseResetsAt(block.resets_at) ?? parseResetsAt(block.resetsAt);
  if (usedPct === undefined && !resetsAt) {
    return undefined;
  }
  return {
    id,
    label,
    ...(usedPct !== undefined
      ? {
          usedPct,
          remainingPct: Math.min(100, Math.max(0, Math.round((100 - usedPct) * 10) / 10)),
        }
      : {}),
    ...(resetsAt ? { resetsAt } : {}),
    ...(minutes !== undefined ? { windowMinutes: minutes } : {}),
  };
}

export function buildWindowsFromClaudeUsage(body: unknown): QuotaWindowSnapshot[] {
  const root = body as Record<string, unknown>;
  const windows: QuotaWindowSnapshot[] = [];

  const base: Array<{ key: string; id: string; label: string; minutes?: number }> = [
    { key: "five_hour", id: "five_hour", label: "5 小时", minutes: 300 },
    { key: "seven_day", id: "seven_day", label: "7 天", minutes: 7 * 24 * 60 },
  ];
  for (const spec of base) {
    const w = windowFromBlock(
      spec.id,
      spec.label,
      root[spec.key] as Record<string, unknown> | undefined,
      spec.minutes,
    );
    if (w) {
      windows.push(w);
    }
  }

  for (const [key, raw] of Object.entries(root)) {
    if (!key.startsWith("seven_day_") || key === "seven_day") {
      continue;
    }
    if (!raw || typeof raw !== "object") {
      continue;
    }
    const w = windowFromBlock(key, key.replace(/_/g, " "), raw as Record<string, unknown>, 7 * 24 * 60);
    if (w) {
      windows.push(w);
    }
  }

  const limits = root.limits;
  if (Array.isArray(limits)) {
    for (const item of limits) {
      if (!item || typeof item !== "object") {
        continue;
      }
      const lim = item as Record<string, unknown>;
      if (lim.kind !== "weekly_scoped") {
        continue;
      }
      const id =
        typeof lim.model === "string"
          ? `weekly_scoped:${lim.model}`
          : typeof lim.id === "string"
            ? lim.id
            : "weekly_scoped";
      const label =
        typeof lim.displayName === "string"
          ? lim.displayName
          : typeof lim.model === "string"
            ? `${lim.model} · 周`
            : "模型周额度";
      const w = windowFromBlock(id, label, lim, 7 * 24 * 60);
      if (w) {
        windows.push(w);
      }
    }
  }

  const extra = root.extra_usage as Record<string, unknown> | undefined;
  const extraW = windowFromBlock("extra_usage", "额外用量", extra);
  if (extraW) {
    windows.push(extraW);
  }

  return windows;
}