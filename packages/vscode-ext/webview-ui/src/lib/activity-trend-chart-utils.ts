import type { DayStat } from "./dashboard-day-stats.js";

export type UsageTimeframe = "7d" | "30d" | "all";

export function seriesDayLimit(timeframe?: UsageTimeframe): number | undefined {
  if (timeframe === "7d") return 7;
  if (timeframe === "30d") return 30;
  return undefined;
}

export function buildTrendSeries(
  map: Record<string, number>,
  dayStats: Record<string, DayStat>,
  timeframe?: UsageTimeframe,
): { d: string; v: number }[] {
  const days = Object.keys(map).sort();
  const limit = seriesDayLimit(timeframe);
  const selected = limit !== undefined ? days.slice(-limit) : days;
  return selected.map((d) => ({ d, v: dayStats[d]?.sessions ?? map[d] ?? 0 }));
}

/** Evenly spaced tick indices, always including first and last when length > 1. */
export function pickXAxisTickIndices(length: number, maxTicks: number): number[] {
  if (length <= 0) return [];
  if (length <= maxTicks) {
    return Array.from({ length }, (_, i) => i);
  }
  const cap = Math.max(2, maxTicks);
  const indices = new Set<number>([0, length - 1]);
  const inner = cap - 2;
  for (let k = 1; k <= inner; k++) {
    indices.add(Math.round((k / (inner + 1)) * (length - 1)));
  }
  return [...indices].sort((a, b) => a - b);
}

export function formatAxisDate(day: string): string {
  const m = day.match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}-${m[2]}` : day;
}

export function nearestPointIndex(
  pointerX: number,
  plotX: number,
  plotWidth: number,
  pointCount: number,
): number {
  if (pointCount <= 0) return 0;
  if (pointCount === 1) return 0;
  const w = Math.max(1, plotWidth);
  const t = Math.max(0, Math.min(1, (pointerX - plotX) / w));
  return Math.round(t * (pointCount - 1));
}

export function yAxisTickValues(maxV: number): number[] {
  if (maxV <= 0) return [0];
  if (maxV === 1) return [0, 1];
  const mid = Math.round(maxV / 2);
  return [0, mid, maxV];
}

export function formatAxisValue(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(0)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(0)}k`;
  return String(v);
}

export function maxXAxisTicks(timeframe?: UsageTimeframe, pointCount?: number): number {
  if (timeframe === "7d") return pointCount && pointCount <= 7 ? pointCount : 7;
  if (timeframe === "30d") return 5;
  return 5;
}