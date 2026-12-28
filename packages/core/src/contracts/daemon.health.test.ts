import { describe, expect, it } from "vitest";
import { HealthResponseSchema } from "./daemon.js";

describe("HealthResponseSchema", () => {
  it("accepts legacy health without build metadata", () => {
    const parsed = HealthResponseSchema.parse({
      status: "ok",
      version: "0.1.4",
      pid: 1,
      uptime_seconds: 0,
    });
    expect(parsed.commit).toBeUndefined();
    expect(parsed.build_date).toBeUndefined();
  });

  it("accepts optional commit and build_date", () => {
    const parsed = HealthResponseSchema.parse({
      status: "ok",
      version: "0.1.4",
      pid: 1,
      uptime_seconds: 3,
      commit: "807425f8",
      build_date: "2026-12-28 10:25",
    });
    expect(parsed.commit).toBe("807425f8");
    expect(parsed.build_date).toBe("2026-12-28 10:25");
  });
});