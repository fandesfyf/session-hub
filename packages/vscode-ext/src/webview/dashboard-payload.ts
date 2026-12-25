import type { ProviderId } from "@session-hub/core";

export interface DaemonUsageData {
  buckets: Array<{
    key: string;
    input_tokens: number;
    output_tokens: number;
    cache_read_tokens: number;
    cache_creation_tokens: number;
    estimated_cost_usd: number;
    session_count: number;
  }>;
  provider_buckets?: DaemonUsageData["buckets"];
  model_buckets?: DaemonUsageData["buckets"];
  daily_buckets?: DaemonUsageData["buckets"];
  quota_snapshots?: Array<{
    provider: ProviderId;
    recorded_at: string;
    used_pct?: number;
    resets_at?: string;
    raw_json: string;
  }>;
}

/** Webview `UsageDashboardPayload` shape (see webview-ui/src/types.ts). */
export interface UsageDashboardPayloadJson {
  buckets: DaemonUsageData["buckets"];
  model_buckets: DaemonUsageData["buckets"];
  daily_buckets?: DaemonUsageData["buckets"];
  quota_snapshots?: DaemonUsageData["quota_snapshots"];
  totals?: {
    session_count: number;
    total_tokens: number;
    estimated_cost_usd: number;
  };
  activity_by_day?: Record<string, number>;
  cost_by_day?: Record<string, number>;
  by_provider?: Record<
    string,
    { tokens: number; cost_usd: number; session_count: number }
  >;
  tokens_by_day?: Record<string, number>;
  providers_without_local_tokens?: string[];
  timeframe?: "7d" | "30d" | "all";
}

export function buildUsageDashboardPayload(
  usage: DaemonUsageData,
): UsageDashboardPayloadJson {
  let session_count = 0;
  let total_tokens = 0;
  let estimated_cost_usd = 0;
  const by_provider: UsageDashboardPayloadJson["by_provider"] = {};

  const providerBuckets =
    usage.provider_buckets && usage.provider_buckets.length > 0
      ? usage.provider_buckets
      : usage.buckets;

  for (const b of providerBuckets) {
    session_count += b.session_count;
    const tokens =
      b.input_tokens +
      b.output_tokens +
      b.cache_read_tokens +
      b.cache_creation_tokens;
    total_tokens += tokens;
    estimated_cost_usd += b.estimated_cost_usd;
    const provider = b.key;
    const prev = by_provider[provider] ?? {
      tokens: 0,
      cost_usd: 0,
      session_count: 0,
    };
    by_provider[provider] = {
      tokens: prev.tokens + tokens,
      cost_usd: prev.cost_usd + b.estimated_cost_usd,
      session_count: prev.session_count + b.session_count,
    };
  }

  const model_buckets =
    usage.model_buckets && usage.model_buckets.length > 0
      ? usage.model_buckets
      : providerBuckets;

  const dailySource =
    usage.daily_buckets && usage.daily_buckets.length > 0
      ? usage.daily_buckets
      : usage.buckets.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(usage.buckets[0]!.key)
        ? usage.buckets
        : [];

  const activity_by_day: Record<string, number> = {};
  const tokens_by_day: Record<string, number> = {};
  const cost_by_day: Record<string, number> = {};
  for (const b of dailySource) {
    activity_by_day[b.key] = b.session_count;
    tokens_by_day[b.key] =
      b.input_tokens +
      b.output_tokens +
      b.cache_read_tokens +
      b.cache_creation_tokens;
    cost_by_day[b.key] = b.estimated_cost_usd;
  }

  const PROVIDERS_WITHOUT_LOCAL_TOKENS = new Set<ProviderId>(["grok"]);

  return {
    buckets: providerBuckets,
    model_buckets,
    daily_buckets: dailySource,
    quota_snapshots: usage.quota_snapshots,
    totals: { session_count, total_tokens, estimated_cost_usd },
    by_provider,
    activity_by_day,
    tokens_by_day,
    cost_by_day,
    providers_without_local_tokens: [...PROVIDERS_WITHOUT_LOCAL_TOKENS],
  };
}