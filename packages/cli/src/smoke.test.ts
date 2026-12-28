import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { printVersionLine } from "./version.js";

const pkgVersion = (
  JSON.parse(
    fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as { version: string }
).version;

describe("@session-hub/cli", () => {
  it("prints a version line", () => {
    expect(printVersionLine()).toBe(`shub ${pkgVersion} (core ${pkgVersion})`);
  });
});