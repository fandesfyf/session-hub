import { describe, expect, it } from "vitest";
import {
  formatSessionDetailMetaLine,
  sessionContextUsage,
  sessionCumulativeUsageLabel,
} from "./session-detail-meta.js";

describe("formatSessionDetailMetaLine", () => {
  it("omits unknown duration and zero files", () => {
    const line = formatSessionDetailMetaLine({
      sessionId: "cursor:de8f23abcdef",
      meta: { totalTurns: 149 },
      messageCount: 149,
      filesChanged: 0,
    });
    expect(line).toBe("de8f23… · 149 条消息");
  });

  it("includes files, duration, and token hint", () => {
    const line = formatSessionDetailMetaLine({
      sessionId: "cursor:de8f23abcdef",
      meta: {
        durationMs: 29 * 60_000,
        filesChanged: 111,
        inputTokens: 200_000,
        outputTokens: 47_000,
        totalTurns: 148,
      },
      messageCount: 981,
      filesChanged: 111,
    });
    expect(line).toContain("981 条消息");
    expect(line).toContain("111 个文件已更改");
    expect(line).toContain("29m");
    expect(line).toContain("Token");
  });
});

describe("sessionContextUsage", () => {
  it("returns null without an explicit context snapshot", () => {
    expect(
      sessionContextUsage({
        inputTokens: 2_300_000,
        outputTokens: 0,
        contextWindow: 1_000_000,
      }),
    ).toBeNull();
  });

  it("derives percent only from contextUsedTokens + contextWindow", () => {
    const u = sessionContextUsage({
      contextUsedTokens: 250_000,
      contextWindow: 1_000_000,
    });
    expect(u?.pct).toBeCloseTo(25, 0);
  });
});

describe("sessionCumulativeUsageLabel", () => {
  it("labels session totals without a window denominator", () => {
    expect(
      sessionCumulativeUsageLabel(
        { inputTokens: 2_000_000, outputTokens: 300_000, cacheReadTokens: 0 },
        40,
      ),
    ).toBe("累计 2.3M · 40 轮");
  });
});