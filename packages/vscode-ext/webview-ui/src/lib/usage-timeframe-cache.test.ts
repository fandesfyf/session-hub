import { describe, expect, it } from "vitest";

import {
  shouldShowUsageFetchLoading,
  usageDashboardApplyMode,
} from "./usage-timeframe-cache.js";

describe("shouldShowUsageFetchLoading", () => {
  it("loads only on cold fetch", () => {
    expect(shouldShowUsageFetchLoading(null, false)).toBe(true);
    expect(shouldShowUsageFetchLoading({ buckets: [] }, false)).toBe(false);
    expect(shouldShowUsageFetchLoading(null, true)).toBe(false);
  });
});

describe("usageDashboardApplyMode", () => {
  it("ignores stale request ids", () => {
    expect(
      usageDashboardApplyMode({
        messageTimeframe: "30d",
        currentTimeframe: "30d",
        messageRequestId: "a",
        latestRequestIdForTimeframe: "b",
      }),
    ).toBe("stale");
  });

  it("updates display when timeframe matches", () => {
    expect(
      usageDashboardApplyMode({
        messageTimeframe: "7d",
        currentTimeframe: "7d",
        messageRequestId: "x",
        latestRequestIdForTimeframe: "x",
      }),
    ).toBe("display");
  });

  it("cache-only when viewing another tab range", () => {
    expect(
      usageDashboardApplyMode({
        messageTimeframe: "30d",
        currentTimeframe: "7d",
        messageRequestId: "x",
        latestRequestIdForTimeframe: "x",
      }),
    ).toBe("cache-only");
  });
});