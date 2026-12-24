import { describe, expect, it } from "vitest";

import {
  quotaResetsAtFromRawJson,
  quotaUsedPctFromRawJson,
} from "./quota-from-raw.js";

describe("quota-from-raw", () => {
  it("reads primary.used_percent from Codex rate_limits JSON", () => {
    expect(
      quotaUsedPctFromRawJson(
        JSON.stringify({ primary: { used_percent: 18.5, resets_in_seconds: 7200 } }),
      ),
    ).toBe(18.5);
  });

  it("derives resets_at from resets_in_seconds when column is NULL", () => {
    const recordedAt = "2026-12-01T10:00:00.000Z";
    const resetsAt = quotaResetsAtFromRawJson(
      JSON.stringify({ primary: { used_percent: 12, resets_in_seconds: 3600 } }),
      recordedAt,
    );
    expect(resetsAt).toBe("2026-12-01T11:00:00.000Z");
  });
});