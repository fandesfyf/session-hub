import { describe, expect, it, beforeAll } from "vitest";
import { setUiLocale } from "./i18n.js";
import {
  buildSparklinePolyline,
  formatSessionDetailMetaLine,
  sessionCacheHitPercent,
  sessionContextUsage,
  sessionCumulativeUsageLabel,
  turnTokenSparklineSeries,
} from "./session-detail-meta.js";

describe("formatSessionDetailMetaLine", () => {
  beforeAll(() => setUiLocale("zh-CN"));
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

describe("sessionCacheHitPercent", () => {
  it("uses cache read over all token columns", () => {
    const pct = sessionCacheHitPercent({
      inputTokens: 100,
      outputTokens: 100,
      cacheReadTokens: 200,
      cacheCreationTokens: 0,
    });
    expect(pct).toBeCloseTo(50, 0);
  });
});

describe("sessionCumulativeUsageLabel", () => {
  it("labels session totals with cache, cost, and turns", () => {
    expect(
      sessionCumulativeUsageLabel(
        {
          inputTokens: 2_000_000,
          outputTokens: 300_000,
          cacheReadTokens: 1_150_000,
          totalCost: 6.97,
        },
        3,
      ),
    ).toBe("累计 3.5M · 缓存 33% · $6.97 · 3 轮");
  });

  it("prefers context snapshot over cumulative wording", () => {
    expect(
      sessionCumulativeUsageLabel(
        {
          contextUsedTokens: 422_000,
          contextWindow: 1_000_000,
          cacheReadTokens: 400_000,
          inputTokens: 10,
          totalCost: 6.97,
        },
        3,
      ),
    ).toContain("422.0k / 1.0M");
    expect(
      sessionCumulativeUsageLabel(
        {
          contextUsedTokens: 422_000,
          contextWindow: 1_000_000,
          cacheReadTokens: 400_000,
          inputTokens: 10,
          totalCost: 6.97,
        },
        3,
      ),
    ).not.toContain("累计");
  });
});

describe("turnTokenSparklineSeries", () => {
  it("builds cumulative series and polyline", () => {
    const series = turnTokenSparklineSeries([
      { turn_index: 0, input_tokens: 10 },
      { turn_index: 1, output_tokens: 5 },
      { turn_index: 2 },
    ]);
    expect(series).toEqual([10, 15]);
    expect(buildSparklinePolyline([10, 15, 20])).toMatch(/[\d.]+,[\d.]+/);
  });
});