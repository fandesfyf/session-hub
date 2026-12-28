import { describe, expect, it, vi } from "vitest";

import {
  buildResumeCommandForSession,
  resolveResumeTerminalCwd,
} from "./resume.js";

describe("buildResumeCommandForSession", () => {
  it("builds codex resume with bare raw id", () => {
    expect(buildResumeCommandForSession("codex:abc-123")).toBe(
      "codex resume abc-123",
    );
  });

  it("builds cursor agent resume with cd into cwd", () => {
    const platform = vi.spyOn(process, "platform", "get").mockReturnValue("linux");
    try {
      expect(
        buildResumeCommandForSession({
          sessionId: "cursor:11111111-2222-3333-4444-555555555555",
          cwd: "/tmp/my project",
        }),
      ).toBe(
        "cd '/tmp/my project' && agent --resume 11111111-2222-3333-4444-555555555555",
      );
    } finally {
      platform.mockRestore();
    }
  });

  it("builds grok resume with --resume flag", () => {
    expect(buildResumeCommandForSession("grok:session-title")).toBe(
      "grok --resume session-title",
    );
  });

  it("builds claude resume", () => {
    expect(buildResumeCommandForSession("claude:abc")).toBe(
      "claude --resume abc",
    );
  });

  it("builds antigravity agy resume", () => {
    expect(buildResumeCommandForSession("antigravity:20add86b-1319-449d-a01c-d75eeb058411")).toBe(
      "agy --resume 20add86b-1319-449d-a01c-d75eeb058411",
    );
  });
});

describe("resolveResumeTerminalCwd", () => {
  it("returns path when it exists", () => {
    expect(resolveResumeTerminalCwd("/")).toBe("/");
  });

  it("drops missing paths", () => {
    expect(resolveResumeTerminalCwd("/no/such/session-hub-path")).toBeUndefined();
  });
});