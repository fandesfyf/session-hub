import type { FileChangeDiff, FileChangeSummary } from "./types.js";

export function isFileChangeDiff(
  f: FileChangeSummary | FileChangeDiff,
): f is FileChangeDiff {
  return "diff" in f && typeof (f as FileChangeDiff).diff === "string";
}