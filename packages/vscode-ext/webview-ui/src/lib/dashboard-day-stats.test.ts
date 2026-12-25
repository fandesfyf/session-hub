import { describe, expect, it } from "vitest";

import { bucketTokenTotal, dayStatsFromDashboard } from "./dashboard-day-stats.js";

describe("dayStatsFromDashboard", () => {
  it("prefers daily_buckets when present", () => {
    const map = dayStatsFromDashboard({
      daily_buckets: [
        {
          key: "2026-01-01",
          session_count: 3,
          input_tokens: 10,
          output_tokens: 5,
          cache_read_tokens: 0,
          cache_creation_tokens: 0,
          estimated_cost_usd: 0.12,
        },
      ],
    });
    expect(map["2026-01-01"]).toEqual({
      sessions: 3,
      tokens: 15,
      costUsd: 0.12,
    });
  });

  it("merges activity/tokens/cost maps", () => {
    const map = dayStatsFromDashboard({
      activity_by_day: { "2026-01-02": 2 },
      tokens_by_day: { "2026-01-02": 99 },
      cost_by_day: { "2026-01-02": 0.5 },
    });
    expect(map["2026-01-02"]).toEqual({ sessions: 2, tokens: 99, costUsd: 0.5 });
  });
});

describe("bucketTokenTotal", () => {
  it("sums all token columns", () => {
    expect(
      bucketTokenTotal({
        key: "x",
        input_tokens: 1,
        output_tokens: 2,
        cache_read_tokens: 3,
        cache_creation_tokens: 4,
        estimated_cost_usd: 0,
        session_count: 1,
      }),
    ).toBe(10);
  });
});