import { describe, expect, it } from "vitest";

import {
  codexQuotaMissingPctNote,
  parseQuotaDisplayMeta,
  quotaUsedPctFromSnapshot,
} from "./dashboard-quota.js";

describe("quotaUsedPctFromSnapshot", () => {
  it("reads used_percent from primary", () => {
    expect(
      quotaUsedPctFromSnapshot({
        raw_json: JSON.stringify({ primary: { used_percent: 42 } }),
      }),
    ).toBe(42);
  });

  it("returns undefined when primary is null", () => {
    expect(
      quotaUsedPctFromSnapshot({
        raw_json: JSON.stringify({ limit_id: "codex", primary: null }),
      }),
    ).toBeUndefined();
  });
});

describe("parseQuotaDisplayMeta", () => {
  it("parses secondary from rate_limits", () => {
    const meta = parseQuotaDisplayMeta(
      JSON.stringify({
        rate_limits: {
          primary: { used_percent: 10 },
          secondary: { used_percent: 90, limit_window_seconds: 604800 * 60 },
        },
      }),
    );
    expect(meta.windows.map((w) => w.id)).toEqual(["primary", "secondary"]);
    expect(meta.windows[1]?.usedPct).toBe(90);
  });
});

describe("codexQuotaMissingPctNote", () => {
  it("explains empty primary on real-shaped snapshot", () => {
    const raw = JSON.stringify({
      limit_id: "codex",
      primary: null,
      secondary: null,
    });
    expect(codexQuotaMissingPctNote(raw)).toMatch(/primary 为空/);
  });
});