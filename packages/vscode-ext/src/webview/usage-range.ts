export type UsageTimeframe = "7d" | "30d" | "all";

export function usageRangeForTimeframe(
  timeframe?: UsageTimeframe,
  nowMs: number = Date.now(),
): { from?: string; to?: string } {
  if (!timeframe || timeframe === "all") {
    return {};
  }
  const days = timeframe === "7d" ? 7 : 30;
  const from = new Date(nowMs - days * 86_400_000).toISOString();
  return { from };
}