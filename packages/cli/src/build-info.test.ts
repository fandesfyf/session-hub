import { describe, expect, it } from "vitest";
import { loadCliBuildInfo } from "./build-info.js";

describe("loadCliBuildInfo", () => {
  it("returns version at minimum", () => {
    const info = loadCliBuildInfo();
    expect(info.version).toMatch(/^\d+\.\d+\.\d+/);
  });
});