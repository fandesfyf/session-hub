import { describe, expect, it } from "vitest";
import {
  aggregateFileChanges,
  fileChangeStatusLabel,
  shortenFilePath,
} from "./aggregate-file-changes.js";
import type { FileChangeSummary } from "../types.js";

describe("aggregateFileChanges", () => {
  it("merges same path and sums stats", () => {
    const files: FileChangeSummary[] = [
      {
        file_path: "/repo/src/a.ts",
        operation: "edit",
        additions: 10,
        deletions: 2,
        turn_index: 1,
      },
      {
        file_path: "/repo/src/a.ts",
        operation: "edit",
        additions: 5,
        deletions: 0,
        turn_index: 3,
      },
      {
        file_path: "/repo/README.md",
        operation: "create",
        additions: 40,
        deletions: 0,
        turn_index: 2,
      },
    ];
    const out = aggregateFileChanges(files);
    expect(out).toHaveLength(2);
    const a = out.find((f) => f.file_path.endsWith("a.ts"));
    expect(a?.additions).toBe(15);
    expect(a?.deletions).toBe(2);
    expect(a?.operation).toBe("edit");
  });

  it("prefers delete over create/edit when mixed", () => {
    const out = aggregateFileChanges([
      {
        file_path: "x.ts",
        operation: "create",
        additions: 1,
        deletions: 0,
        turn_index: 0,
      },
      {
        file_path: "x.ts",
        operation: "delete",
        additions: 0,
        deletions: 1,
        turn_index: 1,
      },
    ]);
    expect(out[0]?.operation).toBe("delete");
    expect(fileChangeStatusLabel(out[0]!.operation)).toBe("DELETED");
  });
});

describe("shortenFilePath", () => {
  it("keeps short paths intact", () => {
    expect(shortenFilePath("src/foo.ts")).toBe("src/foo.ts");
  });
});