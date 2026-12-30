import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({}));

import { isShubMissingError } from "./shub-install-prompt.js";

describe("isShubMissingError", () => {
  it("matches ENOENT and missing shub messages", () => {
    expect(isShubMissingError(Object.assign(new Error("fail"), { code: "ENOENT" }))).toBe(true);
    expect(isShubMissingError(new Error("spawn shub ENOENT"))).toBe(true);
    expect(isShubMissingError(new Error("shub binary not found on PATH"))).toBe(true);
    expect(
      isShubMissingError(new Error("'shub' is not recognized as an internal or external command")),
    ).toBe(true);
  });

  it("ignores unrelated daemon errors", () => {
    expect(isShubMissingError(new Error("Request timeout"))).toBe(false);
    expect(isShubMissingError(new Error("401 Unauthorized"))).toBe(false);
  });
});
