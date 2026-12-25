import { describe, expect, it } from "vitest";

import { buildUsageDashboardPayload } from "./dashboard-payload.js";

describe("buildUsageDashboardPayload", () => {
  it("flattens daemon usage into webview dashboard shape with buckets at top level", () => {
    const payload = buildUsageDashboardPayload({
      buckets: [
        {
          key: "codex",
          input_tokens: 10,
          output_tokens: 5,
          cache_read_tokens: 2,
          cache_creation_tokens: 1,
          estimated_cost_usd: 0.01,
          session_count: 2,
        },
      ],
    });
    expect(payload.buckets).toHaveLength(1);
    expect(payload.buckets[0]?.key).toBe("codex");
    expect(payload.totals?.session_count).toBe(2);
    expect(payload.totals?.total_tokens).toBe(18);
    expect(payload.by_provider?.codex?.session_count).toBe(2);
  });

  it("uses model_buckets for dashboard model chart data", () => {
    const payload = buildUsageDashboardPayload({
      buckets: [
        {
          key: "codex",
          input_tokens: 1,
          output_tokens: 0,
          cache_read_tokens: 0,
          cache_creation_tokens: 0,
          estimated_cost_usd: 0,
          session_count: 1,
        },
      ],
      provider_buckets: [
        {
          key: "codex",
          input_tokens: 1,
          output_tokens: 0,
          cache_read_tokens: 0,
          cache_creation_tokens: 0,
          estimated_cost_usd: 0,
          session_count: 1,
        },
      ],
      model_buckets: [
        {
          key: "gpt-5",
          input_tokens: 10,
          output_tokens: 2,
          cache_read_tokens: 0,
          cache_creation_tokens: 0,
          estimated_cost_usd: 0.02,
          session_count: 3,
        },
      ],
    });
    expect(payload.model_buckets[0]?.key).toBe("gpt-5");
  });

  it("builds activity_by_day from daily_buckets", () => {
    const payload = buildUsageDashboardPayload({
      buckets: [],
      provider_buckets: [],
      model_buckets: [],
      daily_buckets: [
        {
          key: "2026-01-01",
          input_tokens: 10,
          output_tokens: 5,
          cache_read_tokens: 0,
          cache_creation_tokens: 0,
          estimated_cost_usd: 0.01,
          session_count: 3,
        },
        {
          key: "2026-01-02",
          input_tokens: 1,
          output_tokens: 0,
          cache_read_tokens: 0,
          cache_creation_tokens: 0,
          estimated_cost_usd: 0,
          session_count: 2,
        },
      ],
    });
    expect(payload.activity_by_day?.["2026-01-01"]).toBe(3);
    expect(payload.activity_by_day?.["2026-01-02"]).toBe(2);
    expect(payload.tokens_by_day?.["2026-01-01"]).toBe(15);
    expect(payload.cost_by_day?.["2026-01-01"]).toBe(0.01);
  });
});