import { describe, expect, it, vi } from "vitest";

import type { SessionId } from "@session-hub/core";

import { hostRenameSession } from "./host-rename.js";

describe("hostRenameSession", () => {
  it("prompts, calls daemon meta rename, and returns true on success", async () => {
    const meta = vi.fn().mockResolvedValue({ session_id: "codex:abc" });
    const daemon = { meta } as never;
    const prompt = vi.fn().mockResolvedValue("New title");

    const ok = await hostRenameSession(
      daemon,
      "codex:abc" as SessionId,
      "Old title",
      prompt,
    );

    expect(ok).toBe(true);
    expect(prompt).toHaveBeenCalledWith("Old title");
    expect(meta).toHaveBeenCalledWith({
      session_id: "codex:abc",
      action: "rename",
      custom_title: "New title",
    });
  });

  it("returns false when prompt is cancelled", async () => {
    const meta = vi.fn();
    const ok = await hostRenameSession(
      { meta } as never,
      "codex:x" as SessionId,
      "T",
      async () => undefined,
    );
    expect(ok).toBe(false);
    expect(meta).not.toHaveBeenCalled();
  });
});