import { describe, expect, it } from "vitest";

import {
  codexQuotaMissingPctNote,
  formatResetCountdown,
  parseQuotaDisplayMeta,
  quotaProviderSortRank,
  quotaUsedPctFromSnapshot,
  sortQuotaProviderIds,
} from "./dashboard-quota.js";
import type { ProviderId } from "../types.js";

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

describe("formatResetCountdown", () => {
  const base = Date.parse("2026-01-01T00:00:00.000Z");

  it("formats multi-day reset in zh-CN", () => {
    const resetsAt = new Date(base + 617 * 3600_000 + 19 * 60_000).toISOString();
    expect(formatResetCountdown(resetsAt, base, "zh-CN")).toBe(
      "25 天 17 小时后重置",
    );
  });

  it("formats day + hour without minutes when >= 24h", () => {
    const resetsAt = new Date(base + 68 * 3600_000 + 37 * 60_000).toISOString();
    expect(formatResetCountdown(resetsAt, base, "zh-CN")).toBe(
      "2 天 20 小时后重置",
    );
  });

  it("formats hours and minutes under 24h", () => {
    const resetsAt = new Date(base + 3 * 3600_000 + 48 * 60_000).toISOString();
    expect(formatResetCountdown(resetsAt, base, "zh-CN")).toBe(
      "3 小时 48 分钟后重置",
    );
  });

  it("formats English units", () => {
    const resetsAt = new Date(base + 90 * 60_000).toISOString();
    expect(formatResetCountdown(resetsAt, base, "en")).toBe("Resets in 1h 30m");
  });
});

describe("sortQuotaProviderIds", () => {
  const ids = ["cursor", "codex", "grok"] as const satisfies readonly ProviderId[];

  it("ranks providers with quota windows first", () => {
    const snapshots: Record<string, { raw_json: string } | undefined> = {
      cursor: {
        raw_json: JSON.stringify({
          status: "ok",
          windows: [{ id: "plan", label: "x", usedPct: 1 }],
        }),
      },
      codex: {
        raw_json: JSON.stringify({ status: "unsupported", windows: [] }),
      },
      grok: {
        raw_json: JSON.stringify({
          status: "ok",
          windows: [{ id: "w", label: "y", usedPct: 2 }],
        }),
      },
    };
    expect(quotaProviderSortRank(snapshots.cursor)).toBe(0);
    expect(quotaProviderSortRank(snapshots.codex)).toBe(2);
    expect(sortQuotaProviderIds(ids, (p) => snapshots[p])).toEqual([
      "cursor",
      "grok",
      "codex",
    ]);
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