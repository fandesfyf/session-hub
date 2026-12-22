import type { GetSessionChangesOutput } from "@session-hub/core";

export type ApplyPreviewAction = "apply" | "undo" | "reapply";

export function confirmLabelForAction(action: ApplyPreviewAction): string {
  switch (action) {
    case "undo":
      return "Undo";
    case "reapply":
      return "Reapply";
    default:
      return "Apply";
  }
}

export function extractDiffPreview(
  changes: GetSessionChangesOutput,
  filePath: string,
): string | undefined {
  for (const f of changes.files) {
    if (f.file_path === filePath && "diff" in f && typeof f.diff === "string") {
      return f.diff;
    }
  }
  const first = changes.files.find((f) => "diff" in f);
  if (first && "diff" in first) {
    return first.diff;
  }
  return undefined;
}

export function truncateDiffPreview(diffPreview: string | undefined, max = 1200): string {
  if (!diffPreview) {
    return "(no diff preview)";
  }
  return diffPreview.length > max ? `${diffPreview.slice(0, max)}\n…` : diffPreview;
}