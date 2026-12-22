import { describe, expect, it } from "vitest";

import type { ToolCallRecord } from "../types.js";

import {
  buildUnifiedDiff,
  countDiffLineStats,
  parseCodexApplyPatch,
  rebuildDiffFromToolCall,
} from "./diff.js";

describe("diff", () => {
  it("builds unified diff and counts +/- lines", () => {
    const diff = buildUnifiedDiff("src/a.ts", "line1\nline2", "line1\nline2b");
    expect(diff).toContain("--- a/src/a.ts");
    expect(diff).toContain("+++ b/src/a.ts");
    const stats = countDiffLineStats(diff);
    expect(stats.additions).toBeGreaterThanOrEqual(1);
    expect(stats.deletions).toBeGreaterThanOrEqual(1);
  });

  it("rebuilds from Edit tool call", () => {
    const tool: ToolCallRecord = {
      name: "Edit",
      argumentsJson: JSON.stringify({
        file_path: "/tmp/foo.js",
        old_string: "const a = 1;",
        new_string: "const a = 2;",
      }),
    };
    const result = rebuildDiffFromToolCall(tool);
    expect(result).not.toBeNull();
    if (!result || Array.isArray(result)) {
      throw new Error("expected single result");
    }
    expect(result.filePath).toContain("foo.js");
    expect(result.additions).toBe(1);
    expect(result.deletions).toBe(1);
    expect(result.operation).toBe("edit");
  });

  it("rebuilds from Write tool call", () => {
    const tool: ToolCallRecord = {
      name: "Write",
      argumentsJson: JSON.stringify({
        file_path: "./new.txt",
        content: "hello\nworld",
      }),
    };
    const result = rebuildDiffFromToolCall(tool, "/var/proj");
    if (!result || Array.isArray(result)) {
      throw new Error("expected single");
    }
    expect(result.operation).toBe("create");
    expect(result.additions).toBe(2);
  });

  it("rebuilds from MultiEdit tool call", () => {
    const tool: ToolCallRecord = {
      name: "MultiEdit",
      argumentsJson: JSON.stringify({
        file_path: "/tmp/m.ts",
        edits: [
          { old_string: "a", new_string: "b" },
          { old_string: "c", new_string: "d" },
        ],
      }),
    };
    const result = rebuildDiffFromToolCall(tool);
    if (!result || Array.isArray(result)) {
      throw new Error("expected single");
    }
    expect(result.additions).toBe(2);
    expect(result.deletions).toBe(2);
  });

  it("rebuilds from apply_patch", () => {
    const patch = `*** Begin Patch
*** Update File: lib/x.py
@@
-old
+new
*** End Patch`;
    const tool: ToolCallRecord = {
      name: "apply_patch",
      argumentsJson: JSON.stringify({ patch }),
    };
    const result = rebuildDiffFromToolCall(tool);
    expect(Array.isArray(result)).toBe(true);
    if (!Array.isArray(result)) {
      throw new Error("expected array");
    }
    expect(result[0]?.filePath).toContain("x.py");
    expect(result[0]?.additions).toBe(1);
    expect(parseCodexApplyPatch(patch)).toHaveLength(1);
  });
});