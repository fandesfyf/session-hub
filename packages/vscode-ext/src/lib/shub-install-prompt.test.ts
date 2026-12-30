import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({}));

import { installShubCommand, isShubMissingError } from "./shub-install-prompt.js";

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

describe("installShubCommand", () => {
  it("pins exact semver when valid and falls back to latest otherwise", () => {
    expect(installShubCommand("0.1.7")).toBe(
      "npm install -g @session-hub/cli@0.1.7 @session-hub/mcp-server@0.1.7",
    );
    expect(installShubCommand("")).toBe(
      "npm install -g @session-hub/cli @session-hub/mcp-server",
    );
  });
});
