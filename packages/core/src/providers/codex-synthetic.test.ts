import { describe, expect, it } from "vitest";

import { isCodexSyntheticUserMessage } from "./codex.js";

describe("codex synthetic user messages", () => {
  it("flags injected AGENTS.md and env context", () => {
    expect(
      isCodexSyntheticUserMessage("# AGENTS.md instructions\n\nFollow these rules."),
    ).toBe(true);
    expect(
      isCodexSyntheticUserMessage(
        "/home/fandes bash 2026-09-24 Asia/Shanghai /home/fandes",
      ),
    ).toBe(true);
    expect(isCodexSyntheticUserMessage("How do I fix the OTA build?")).toBe(false);
  });
});