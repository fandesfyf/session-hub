import { buildUsageDashboardPayload, type DaemonUsageData } from "./dashboard-payload.js";
import { usageRangeForTimeframe } from "./usage-range.js";

export type UsageDashboardDaemon = {
  usage: (query: {
    group_by: "day";
    from?: string;
    to?: string;
  }) => Promise<DaemonUsageData>;
};

/** Single daemon round-trip: /usage returns provider, model, and daily buckets together. */
export async function fetchUsageDashboardPayload(
  daemon: UsageDashboardDaemon,
  timeframe?: "7d" | "30d" | "all",
) {
  const range = usageRangeForTimeframe(timeframe);
  const usage = await daemon.usage({ group_by: "day", ...range });
  const payload = buildUsageDashboardPayload(usage);
  if (timeframe) {
    payload.timeframe = timeframe;
  }
  return payload;
}