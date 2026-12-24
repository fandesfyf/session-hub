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
});