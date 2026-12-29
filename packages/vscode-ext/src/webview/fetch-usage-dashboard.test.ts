import { describe, expect, it, vi } from "vitest";

import { fetchUsageDashboardPayload } from "./fetch-usage-dashboard.js";

describe("fetchUsageDashboardPayload", () => {
  it("calls daemon.usage once with day grouping and range", async () => {
    const usage = vi.fn().mockResolvedValue({
      buckets: [],
      provider_buckets: [],
      model_buckets: [],
      daily_buckets: [],
    });
    await fetchUsageDashboardPayload({ usage }, "30d");
    expect(usage).toHaveBeenCalledTimes(1);
    expect(usage).toHaveBeenCalledWith(
      expect.objectContaining({ group_by: "day", from: expect.any(String) }),
    );
  });
});