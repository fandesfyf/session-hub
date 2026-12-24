import { describe, expect, it } from "vitest";

import {
  isCodexSyntheticUserMessage,
  stripCodexUserMessageDecorations,
} from "./codex.js";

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
    expect(
      isCodexSyntheticUserMessage(
        "<environment_context>\n/home/fandes bash 2026-09-24\n</environment_context>",
      ),
    ).toBe(true);
  });

  it("keeps real user text after stripping environment_context wrappers", () => {
    const text = stripCodexUserMessageDecorations(
      `<environment_context>\n/home/fandes bash 2026-09-24\n</environment_context>\n\n你现在有几个skill和mcp`,
    );
    expect(text).toBe("你现在有几个skill和mcp");
    expect(isCodexSyntheticUserMessage(text)).toBe(false);
  });
});