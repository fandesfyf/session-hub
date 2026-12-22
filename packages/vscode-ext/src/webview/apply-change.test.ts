import { describe, expect, it } from "vitest";

import {
  confirmLabelForAction,
  extractDiffPreview,
} from "./apply-change-logic.js";

describe("confirmLabelForAction", () => {
  it("maps actions to modal button labels", () => {
    expect(confirmLabelForAction("apply")).toBe("Apply");
    expect(confirmLabelForAction("undo")).toBe("Undo");
    expect(confirmLabelForAction("reapply")).toBe("Reapply");
  });
});

describe("extractDiffPreview", () => {
  it("finds diff for matching file", () => {
    const diff = extractDiffPreview(
      {
        session_id: "codex:x",
        format: "diff",
        files: [
          {
            file_path: "/a.ts",
            operation: "edit",
            additions: 1,
            deletions: 0,
            turn_index: 2,
            diff: "+hello",
          },
        ],
      },
      "/a.ts",
    );
    expect(diff).toBe("+hello");
  });
});