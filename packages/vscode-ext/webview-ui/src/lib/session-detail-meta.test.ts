import { describe, expect, it } from "vitest";
import {
  formatSessionDetailMetaLine,
  sessionContextUsage,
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
  it("derives percent from token totals", () => {
    const u = sessionContextUsage({
      inputTokens: 250_000,
      outputTokens: 0,
      contextWindow: 1_000_000,
    });
    expect(u?.pct).toBeCloseTo(25, 0);
  });
});