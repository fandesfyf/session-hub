import { describe, expect, it } from "vitest";
import { printVersionLine } from "./version.js";

describe("@session-hub/cli", () => {
  it("prints a version line", () => {
    expect(printVersionLine()).toMatch(/^shub 0\.0\.0/);
  });
});