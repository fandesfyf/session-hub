import type { FileChangeSummary } from "../types.js";

export type AggregatedFileChange = {
  file_path: string;
  additions: number;
  deletions: number;
  operation: FileChangeSummary["operation"];
};

const OP_RANK: Record<FileChangeSummary["operation"], number> = {
  delete: 3,
  create: 2,
  edit: 1,
};

/** Merge repeated edits to the same path into one row (sum +/-, strongest operation). */
export function aggregateFileChanges(
  files: FileChangeSummary[],
): AggregatedFileChange[] {
  const map = new Map<string, AggregatedFileChange>();
  for (const f of files) {
    const prev = map.get(f.file_path);
    if (!prev) {
      map.set(f.file_path, {
        file_path: f.file_path,
        additions: f.additions,
        deletions: f.deletions,
        operation: f.operation,
      });
      continue;
    }
    prev.additions += f.additions;
    prev.deletions += f.deletions;
    if (OP_RANK[f.operation] > OP_RANK[prev.operation]) {
      prev.operation = f.operation;
    }
  }
  return [...map.values()].sort((a, b) => a.file_path.localeCompare(b.file_path));
}

export function fileChangeStatusLabel(
  operation: FileChangeSummary["operation"],
): "CREATED" | "UPDATED" | "DELETED" {
  switch (operation) {
    case "create":
      return "CREATED";
    case "delete":
      return "DELETED";
    default:
      return "UPDATED";
  }
}

export function shortenFilePath(filePath: string, maxLen = 52): string {
  if (filePath.length <= maxLen) return filePath;
  const norm = filePath.replace(/\\/g, "/");
  const base = norm.split("/").pop() ?? norm;
  if (base.length >= maxLen - 1) {
    return `…${base.slice(-(maxLen - 1))}`;
  }
  const prefix = norm.slice(0, norm.length - base.length - 1);
  const tail = `…/${base}`;
  if (tail.length >= maxLen) return tail.slice(-maxLen);
  const room = maxLen - tail.length;
  const head = prefix.length > room ? `…${prefix.slice(-(room - 1))}` : prefix;
  return `${head}${tail}`;
}