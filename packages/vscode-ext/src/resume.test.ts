import { describe, expect, it } from "vitest";

import { buildResumeCommandForSession } from "./resume.js";

describe("buildResumeCommandForSession", () => {
  it("builds codex resume", () => {
    expect(buildResumeCommandForSession("codex:abc-123")).toBe(
      "codex resume abc-123",
    );
  });
});