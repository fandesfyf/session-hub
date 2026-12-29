import { describe, expect, it } from "vitest";

import {
  buildTrendSeries,
  formatAxisDate,
  nearestPointIndex,
  pickXAxisTickIndices,
  yAxisTickValues,
} from "./activity-trend-chart-utils.js";

describe("nearestPointIndex", () => {
  it("maps edges to first and last index", () => {
    expect(nearestPointIndex(0, 0, 100, 5)).toBe(0);
    expect(nearestPointIndex(100, 0, 100, 5)).toBe(4);
  });

  it("picks closest index along the plot width", () => {
    expect(nearestPointIndex(50, 0, 100, 3)).toBe(1);
    expect(nearestPointIndex(25, 0, 100, 5)).toBe(1);
  });
});

describe("pickXAxisTickIndices", () => {
  it("returns all indices when series is short", () => {
    expect(pickXAxisTickIndices(4, 5)).toEqual([0, 1, 2, 3]);
  });

  it("includes first and last for long series", () => {
    const ticks = pickXAxisTickIndices(30, 5);
    expect(ticks[0]).toBe(0);
    expect(ticks[ticks.length - 1]).toBe(29);
    expect(ticks.length).toBeLessThanOrEqual(5);
  });
});

describe("buildTrendSeries", () => {
  it("limits to 7 days for 7d timeframe", () => {
    const map: Record<string, number> = {};
    for (let i = 1; i <= 10; i++) {
      map[`2026-01-${String(i).padStart(2, "0")}`] = i;
    }
    const series = buildTrendSeries(map, {}, "7d");
    expect(series).toHaveLength(7);
    expect(series[0]!.d).toBe("2026-01-04");
    expect(series[6]!.d).toBe("2026-01-10");
  });
});

describe("formatAxisDate", () => {
  it("formats as MM-DD", () => {
    expect(formatAxisDate("2026-03-08")).toBe("03-08");
  });
});

describe("yAxisTickValues", () => {
  it("returns 0, mid, max", () => {
    expect(yAxisTickValues(100)).toEqual([0, 50, 100]);
  });
});