import type { UsageBucket, UsageDashboardPayload } from "../types.js";

export type DayStat = {
  sessions: number;
  tokens: number;
  costUsd: number;
};

/** Merge per-day session / token / cost fields from dashboard payload. */
export function dayStatsFromDashboard(
  data: Pick<
    UsageDashboardPayload,
    "daily_buckets" | "activity_by_day" | "tokens_by_day" | "cost_by_day"
  > | null,
): Record<string, DayStat> {
  if (!data) return {};
  const out: Record<string, DayStat> = {};

  if (data.daily_buckets && data.daily_buckets.length > 0) {
    for (const b of data.daily_buckets) {
      out[b.key] = bucketToDayStat(b);
    }
    return out;
  }

  const days = new Set<string>();
  for (const d of Object.keys(data.activity_by_day ?? {})) days.add(d);
  for (const d of Object.keys(data.tokens_by_day ?? {})) days.add(d);
  for (const d of Object.keys(data.cost_by_day ?? {})) days.add(d);
  for (const day of days) {
    out[day] = {
      sessions: data.activity_by_day?.[day] ?? 0,
      tokens: data.tokens_by_day?.[day] ?? 0,
      costUsd: data.cost_by_day?.[day] ?? 0,
    };
  }
  return out;
}

export function bucketTokenTotal(b: UsageBucket): number {
  return (
    b.input_tokens +
    b.output_tokens +
    b.cache_read_tokens +
    b.cache_creation_tokens
  );
}

function bucketToDayStat(b: UsageBucket): DayStat {
  return {
    sessions: b.session_count,
    tokens: bucketTokenTotal(b),
    costUsd: b.estimated_cost_usd,
  };
}