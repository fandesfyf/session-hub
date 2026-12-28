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

  it("decodes macOS Users- slugs to /Users/<user>/...", () => {
    const paths = new Set([
      "/Users/alice",
      "/Users/alice/workspace",
      "/Users/alice/workspace/my-app",
    ]);
    const exists = (p: string) => paths.has(p);
    expect(decodeCursorProjectSlug("Users-alice-workspace-my-app", exists)).toBe(
      "/Users/alice/workspace/my-app",
    );
    expect(decodeCursorProjectSlug("users-alice-workspace-my-app", exists)).toBe(
      "/Users/alice/workspace/my-app",
    );
  });

  it("decodes Windows drive slugs to C:/Users/...", () => {
    const paths = new Set([
      "C:/Users/alice",
      "C:/Users/alice/workspace",
      "C:/Users/alice/workspace/my-app",
    ]);
    const exists = (p: string) => paths.has(p.replace(/\\/g, "/"));
    expect(decodeCursorProjectSlug("C-Users-alice-workspace-my-app", exists)).toBe(
      "C:/Users/alice/workspace/my-app",
    );
    expect(decodeCursorProjectSlug("c-Users-alice-workspace-my-app", exists)).toBe(
      "C:/Users/alice/workspace/my-app",
    );
  });
});