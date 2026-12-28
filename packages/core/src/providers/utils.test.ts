import { describe, expect, it } from "vitest";

import { decodeCursorProjectSlug } from "./utils.js";

describe("decodeCursorProjectSlug", () => {
  it("resolves dotted hidden directory segments (e.g. .config)", () => {
    const paths = new Set([
      "/home/fandes",
      "/home/fandes/.config",
      "/home/fandes/.config/lejuhub-agent-toolkit",
      "/home/fandes/.config/lejuhub-agent-toolkit/sessions",
      "/home/fandes/.config/lejuhub-agent-toolkit/sessions/mr-2433-34",
    ]);
    const exists = (p: string) => paths.has(p);
    expect(
      decodeCursorProjectSlug(
        "home-fandes-config-lejuhub-agent-toolkit-sessions-mr-2433-34",
        exists,
      ),
    ).toBe("/home/fandes/.config/lejuhub-agent-toolkit/sessions/mr-2433-34");
  });
});