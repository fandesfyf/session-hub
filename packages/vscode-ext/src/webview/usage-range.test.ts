import { describe, expect, it } from "vitest";

import { usageRangeForTimeframe } from "./usage-range.js";

describe("usageRangeForTimeframe", () => {
  const now = Date.parse("2026-06-15T12:00:00.000Z");

  it("returns empty range for all", () => {
    expect(usageRangeForTimeframe("all", now)).toEqual({});
    expect(usageRangeForTimeframe(undefined, now)).toEqual({});
  });

  it("computes 7d and 30d from anchors", () => {
    expect(usageRangeForTimeframe("7d", now)).toEqual({
      from: "2026-06-08T12:00:00.000Z",
    });
    expect(usageRangeForTimeframe("30d", now)).toEqual({
      from: "2026-05-16T12:00:00.000Z",
    });
  });
});