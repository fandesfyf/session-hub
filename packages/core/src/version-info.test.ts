import { describe, expect, it } from "vitest";
import { formatVersionDisplay, versionsMismatch } from "./version-info.js";

describe("formatVersionDisplay", () => {
  it("joins version, date, and commit", () => {
    expect(
      formatVersionDisplay({
        version: "0.1.4",
        buildDate: "2026-12-28 10:25",
        commit: "807425f8",
      }),
    ).toBe("0.1.4 · 2026-12-28 10:25 · 807425f8");
  });

  it("omits unknown commit", () => {
    expect(
      formatVersionDisplay({ version: "0.1.4", commit: "unknown" }),
    ).toBe("0.1.4");
  });
});

describe("versionsMismatch", () => {
  it("detects version drift", () => {
    expect(
      versionsMismatch(
        { version: "0.1.4", commit: "aaa" },
        { version: "0.1.3", commit: "aaa" },
      ),
    ).toBe(true);
  });

  it("detects commit drift when versions match", () => {
    expect(
      versionsMismatch(
        { version: "0.1.4", commit: "11111111" },
        { version: "0.1.4", commit: "22222222" },
      ),
    ).toBe(true);
  });

  it("ignores missing commit on either side", () => {
    expect(
      versionsMismatch({ version: "0.1.4" }, { version: "0.1.4", commit: "x" }),
    ).toBe(false);
  });
});