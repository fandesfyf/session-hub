import { describe, expect, it } from "vitest";

import { windowsFromCodexRateLimits } from "./quota-codex-rate-limits.js";

describe("windowsFromCodexRateLimits", () => {
  it("parses primary and secondary windows", () => {
    const recordedAt = "2026-12-01T10:00:00.000Z";
    const windows = windowsFromCodexRateLimits(
      {
        primary: {
          used_percent: 10,
          limit_window_seconds: 18_000,
          resets_at: "2026-12-01T15:00:00.000Z",
        },
        secondary: {
          used_percent: 42,
          limit_window_seconds: 6_048_000,
          resets_at: "2026-12-08T00:00:00.000Z",
        },
      },
      recordedAt,
    );
    expect(windows).toHaveLength(2);
    expect(windows[0]?.id).toBe("primary");
    expect(windows[0]?.usedPct).toBe(10);
    expect(windows[0]?.windowMinutes).toBe(300);
    expect(windows[1]?.id).toBe("secondary");
    expect(windows[1]?.usedPct).toBe(42);
  });
});