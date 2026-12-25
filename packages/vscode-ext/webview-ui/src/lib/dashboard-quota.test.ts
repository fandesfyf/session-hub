import { describe, expect, it } from "vitest";

import { codexQuotaMissingPctNote, quotaUsedPctFromSnapshot } from "./dashboard-quota.js";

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