import type { UsageDashboardPayload } from "../types.js";

export type UsageTimeframe = "7d" | "30d" | "all";

export type UsageTimeframeCache = Record<UsageTimeframe, UsageDashboardPayload | null>;

export function emptyUsageTimeframeCache(): UsageTimeframeCache {
  return { "7d": null, "30d": null, all: null };
}

/** True when the UI should show a loading / waiting state before any data. */
export function shouldShowUsageFetchLoading(
  cached: UsageDashboardPayload | null | undefined,
  background: boolean,
): boolean {
  return !background && !cached;
}

export type UsageDashboardApplyMode = "display" | "cache-only" | "stale";

export function usageDashboardApplyMode(opts: {
  messageTimeframe: UsageTimeframe;
  currentTimeframe: UsageTimeframe;
  messageRequestId?: string;
  latestRequestIdForTimeframe?: string;
}): UsageDashboardApplyMode {
  const { messageTimeframe, currentTimeframe, messageRequestId, latestRequestIdForTimeframe } =
    opts;
  if (
    messageRequestId &&
    latestRequestIdForTimeframe &&
    messageRequestId !== latestRequestIdForTimeframe
  ) {
    return "stale";
  }
  return messageTimeframe === currentTimeframe ? "display" : "cache-only";
}