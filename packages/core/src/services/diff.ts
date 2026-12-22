import type { FileChangeRecord, ToolCallRecord } from "../types.js";
import { normalizeFilePath } from "./paths.js";

export interface DiffRebuildResult {
  filePath: string;
  unifiedDiff: string;
  additions: number;
  deletions: number;
  operation: FileChangeRecord["operation"];
}

function parseArguments(argsJson?: string): Record<string, unknown> {
  if (!argsJson) {
    return {};
  }
  try {
    return JSON.parse(argsJson) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function pickString(
  obj: Record<string, unknown>,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === "string") {
      return v;
    }
  }
  return undefined;
}

export function countDiffLineStats(unifiedDiff: string): {
  additions: number;
  deletions: number;
} {
  let additions = 0;
  let deletions = 0;
  for (const line of unifiedDiff.split("\n")) {
    if (line.startsWith("+++") || line.startsWith("---")) {
      continue;
    }
    if (line.startsWith("+")) {
      additions++;
    } else if (line.startsWith("-")) {
      deletions++;
    }
  }
  return { additions, deletions };
}

export function buildUnifiedDiff(
  filePath: string,
  oldContent: string,
  newContent: string,
  contextLabel?: { old: string; new: string },
): string {
  const oldLabel = contextLabel?.old ?? `a/${filePath}`;
  const newLabel = contextLabel?.new ?? `b/${filePath}`;
  const oldLines = oldContent === "" ? [] : oldContent.split("\n");
  const newLines = newContent === "" ? [] : newContent.split("\n");

  const parts: string[] = [
    `--- ${oldLabel}`,
    `+++ ${newLabel}`,
  ];

  if (oldLines.length === 0 && newLines.length === 0) {
    parts.push("@@ -0,0 +0,0 @@");
    return parts.join("\n");
  }

  if (oldLines.length === 0) {
    parts.push(`@@ -0,0 +1,${newLines.length} @@`);
    for (const line of newLines) {
      parts.push(`+${line}`);
    }
    return parts.join("\n");
  }

  if (newLines.length === 0) {
    parts.push(`@@ -1,${oldLines.length} +0,0 @@`);
    for (const line of oldLines) {
      parts.push(`-${line}`);
    }
    return parts.join("\n");
  }

  const maxLen = Math.max(oldLines.length, newLines.length);
  const hunkOld: string[] = [];
  const hunkNew: string[] = [];

  let oi = 0;
  let ni = 0;
  while (oi < oldLines.length || ni < newLines.length) {
    const oLine = oi < oldLines.length ? oldLines[oi] : undefined;
    const nLine = ni < newLines.length ? newLines[ni] : undefined;
    if (oLine === nLine) {
      hunkOld.push(` ${oLine}`);
      hunkNew.push(` ${nLine}`);
      oi++;
      ni++;
    } else if (nLine !== undefined && (oLine === undefined || oLine !== nLine)) {
      if (oLine !== undefined && !newLines.slice(ni).includes(oLine)) {
        hunkOld.push(`-${oLine}`);
        oi++;
      } else {
        hunkNew.push(`+${nLine}`);
        ni++;
      }
    } else if (oLine !== undefined) {
      hunkOld.push(`-${oLine}`);
      oi++;
    }
    if (hunkOld.length + hunkNew.length > maxLen * 4) {
      break;
    }
  }

  const body: string[] = [];
  for (const line of hunkOld) {
    if (line.startsWith("-") || line.startsWith(" ")) {
      body.push(line);
    }
  }
  for (const line of hunkNew) {
    if (line.startsWith("+")) {
      body.push(line);
    }
  }

  if (body.length === 0) {
    for (let i = 0; i < Math.max(oldLines.length, newLines.length); i++) {
      const ol = oldLines[i];
      const nl = newLines[i];
      if (ol === nl) {
        if (ol !== undefined) {
          body.push(` ${ol}`);
        }
      } else {
        if (ol !== undefined) {
          body.push(`-${ol}`);
        }
        if (nl !== undefined) {
          body.push(`+${nl}`);
        }
      }
    }
  }

  const oldCount = body.filter((l) => l.startsWith("-") || l.startsWith(" ")).length;
  const newCount = body.filter((l) => l.startsWith("+") || l.startsWith(" ")).length;
  parts.push(`@@ -1,${Math.max(1, oldCount)} +1,${Math.max(1, newCount)} @@`);
  parts.push(...body);

  return parts.join("\n");
}

export interface ParsedCodexPatch {
  filePath: string;
  operation: "create" | "edit" | "delete";
  oldContent: string;
  newContent: string;
}

/** Parse Codex-style `apply_patch` block (*** Begin Patch …). */
export function parseCodexApplyPatch(patchText: string): ParsedCodexPatch[] {
  const results: ParsedCodexPatch[] = [];
  const text = patchText.trim();
  if (!text) {
    return results;
  }

  const blocks = text.split(/\*\*\* Begin Patch|\*\*\* End Patch/);
  for (const block of blocks) {
    const chunk = block.trim();
    if (!chunk || chunk === "") {
      continue;
    }

    let operation: ParsedCodexPatch["operation"] = "edit";
    let filePath = "";
    const lines = chunk.split("\n");
    const bodyLines: string[] = [];
    let mode: "old" | "new" | "context" = "context";

    for (const line of lines) {
      if (line.startsWith("*** Add File:")) {
        operation = "create";
        filePath = line.slice("*** Add File:".length).trim();
        mode = "new";
        continue;
      }
      if (line.startsWith("*** Delete File:")) {
        operation = "delete";
        filePath = line.slice("*** Delete File:".length).trim();
        mode = "old";
        continue;
      }
      if (line.startsWith("*** Update File:")) {
        operation = "edit";
        filePath = line.slice("*** Update File:".length).trim();
        continue;
      }
      if (line.startsWith("@@")) {
        mode = "context";
        continue;
      }
      if (line.startsWith("-")) {
        bodyLines.push(line);
        continue;
      }
      if (line.startsWith("+")) {
        bodyLines.push(line);
        continue;
      }
      if (mode === "new" && line.startsWith("+")) {
        bodyLines.push(line);
      } else if (mode === "new") {
        bodyLines.push(`+${line}`);
      }
    }

    if (!filePath) {
      continue;
    }

    const oldParts: string[] = [];
    const newParts: string[] = [];
    for (const line of bodyLines) {
      if (line.startsWith("-")) {
        oldParts.push(line.slice(1));
      } else if (line.startsWith("+")) {
        newParts.push(line.slice(1));
      }
    }

    if (operation === "create") {
      const contentLines = lines
        .filter((l) => !l.startsWith("***") && !l.startsWith("@@"))
        .map((l) => (l.startsWith("+") ? l.slice(1) : l));
      results.push({
        filePath,
        operation,
        oldContent: "",
        newContent: contentLines.join("\n"),
      });
      continue;
    }

    if (operation === "delete") {
      results.push({
        filePath,
        operation,
        oldContent: oldParts.join("\n"),
        newContent: "",
      });
      continue;
    }

    results.push({
      filePath,
      operation: "edit",
      oldContent: oldParts.join("\n"),
      newContent: newParts.join("\n"),
    });
  }

  return results;
}

function rebuildFromEditArgs(
  args: Record<string, unknown>,
  cwd?: string,
): DiffRebuildResult | null {
  const filePath = pickString(args, [
    "file_path",
    "filePath",
    "path",
    "target_file",
  ]);
  if (!filePath) {
    return null;
  }
  const oldString = pickString(args, ["old_string", "oldString"]) ?? "";
  const newString = pickString(args, ["new_string", "newString"]) ?? "";
  const normalized = normalizeFilePath(filePath, cwd);
  const unifiedDiff = buildUnifiedDiff(normalized, oldString, newString);
  const stats = countDiffLineStats(unifiedDiff);
  const operation: FileChangeRecord["operation"] =
    oldString === "" ? "create" : newString === "" ? "delete" : "edit";
  return {
    filePath: normalized,
    unifiedDiff,
    additions: stats.additions,
    deletions: stats.deletions,
    operation,
  };
}

function rebuildFromWriteArgs(
  args: Record<string, unknown>,
  cwd?: string,
): DiffRebuildResult | null {
  const filePath = pickString(args, [
    "file_path",
    "filePath",
    "path",
    "target_file",
  ]);
  const content = pickString(args, ["content", "contents", "data"]) ?? "";
  if (!filePath) {
    return null;
  }
  const normalized = normalizeFilePath(filePath, cwd);
  const unifiedDiff = buildUnifiedDiff(normalized, "", content);
  const stats = countDiffLineStats(unifiedDiff);
  return {
    filePath: normalized,
    unifiedDiff,
    additions: stats.additions,
    deletions: 0,
    operation: "create",
  };
}

function rebuildFromMultiEditArgs(
  args: Record<string, unknown>,
  cwd?: string,
): DiffRebuildResult | null {
  const filePath = pickString(args, ["file_path", "filePath", "path"]);
  const edits = args.edits;
  if (!filePath || !Array.isArray(edits)) {
    return null;
  }
  const normalized = normalizeFilePath(filePath, cwd);
  const hunks: string[] = [];
  let additions = 0;
  let deletions = 0;

  for (const edit of edits) {
    if (!edit || typeof edit !== "object") {
      continue;
    }
    const rec = edit as Record<string, unknown>;
    const oldString = pickString(rec, ["old_string", "oldString"]) ?? "";
    const newString = pickString(rec, ["new_string", "newString"]) ?? "";
    const chunk = buildUnifiedDiff(normalized, oldString, newString);
  const stats = countDiffLineStats(chunk);
    additions += stats.additions;
    deletions += stats.deletions;
    hunks.push(chunk);
  }

  return {
    filePath: normalized,
    unifiedDiff: hunks.join("\n"),
    additions,
    deletions,
    operation: "edit",
  };
}

function rebuildFromApplyPatchArgs(
  args: Record<string, unknown>,
  cwd?: string,
): DiffRebuildResult[] {
  const patch =
    pickString(args, ["patch", "input", "content"]) ??
    (typeof args.patch === "string" ? args.patch : undefined);
  if (!patch) {
    return [];
  }
  const parsed = parseCodexApplyPatch(patch);
  return parsed.map((p) => {
    const normalized = normalizeFilePath(p.filePath, cwd);
    const unifiedDiff = buildUnifiedDiff(
      normalized,
      p.oldContent,
      p.newContent,
    );
    const stats = countDiffLineStats(unifiedDiff);
    return {
      filePath: normalized,
      unifiedDiff,
      additions: stats.additions,
      deletions: stats.deletions,
      operation: p.operation,
    };
  });
}

/** Rebuild unified diff(s) from a single tool call record. */
export function rebuildDiffFromToolCall(
  tool: ToolCallRecord,
  cwd?: string,
): DiffRebuildResult | DiffRebuildResult[] | null {
  const name = tool.name.toLowerCase();
  const args = parseArguments(tool.argumentsJson);

  if (name === "edit" || name === "strreplace" || name === "search_replace") {
    return rebuildFromEditArgs(args, cwd);
  }
  if (name === "write" || name === "writefile" || name === "create") {
    return rebuildFromWriteArgs(args, cwd);
  }
  if (name === "multiedit" || name === "multi_edit") {
    return rebuildFromMultiEditArgs(args, cwd);
  }
  if (name === "apply_patch" || name === "applypatch") {
    return rebuildFromApplyPatchArgs(args, cwd);
  }

  if (pickString(args, ["old_string", "new_string"])) {
    return rebuildFromEditArgs(args, cwd);
  }
  if (pickString(args, ["patch"])) {
    return rebuildFromApplyPatchArgs(args, cwd);
  }

  return null;
}

export function toFileChangeRecord(
  result: DiffRebuildResult,
  turnIndex: number,
  timestamp?: string,
): FileChangeRecord {
  return {
    filePath: result.filePath,
    operation: result.operation,
    additions: result.additions,
    deletions: result.deletions,
    turnIndex,
    timestamp,
  };
}