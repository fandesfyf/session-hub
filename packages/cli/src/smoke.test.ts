import { describe, expect, it } from "vitest";
import { printVersionLine } from "./version.js";

describe("@session-hub/cli", () => {
  it("prints a version line", () => {
    expect(printVersionLine()).toMatch(/^shub 0\.1\.2 \(core 0\.1\.2\)/);
  });
});