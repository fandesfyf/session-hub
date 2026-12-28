import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, posix, win32 } from "node:path";

import type { FileChangeRecord, ToolCallRecord } from "../types.js";

/** Expand leading `~` for display/normalization (fixtures use `/workspace/...`). */
export function expandTilde(filePath: string): string {
  if (filePath.startsWith("~/")) {
    return join(homedir(), filePath.slice(2));
  }
  return filePath;
}

/**
 * Decode Cursor project folder slug → workspace path.
 * `home-*` (Linux), `users-*` (macOS), `c-users-*` (Windows drive letter).
 */
const decodedSlugCache = new Map<string, string>();

function isWindowsDriveBase(base: string): boolean {
  return /^[A-Za-z]:[/\\]/.test(base) || /^[A-Za-z]:$/.test(base);
}

function joinSlugPath(base: string, ...segments: string[]): string {
  const n = base.replace(/\\/g, "/");
  if (isWindowsDriveBase(n)) {
    const root = n.endsWith("/") ? n.slice(0, -1) : n;
    return segments.reduce((acc, seg) => `${acc}/${seg}`, root);
  }
  return posix.join(base, ...segments);
}

function joinPathSegment(
  base: string,
  segment: string,
  exists: (p: string) => boolean,
): string | undefined {
  const plain = joinSlugPath(base, segment);
  if (exists(plain)) {
    return plain;
  }
  const dotted = joinSlugPath(base, `.${segment}`);
  if (exists(dotted)) {
    return dotted;
  }
  if (isWindowsDriveBase(base)) {
    const plainWin = win32.join(base, segment);
    if (exists(plainWin)) {
      return plainWin.replace(/\\/g, "/");
    }
    const dottedWin = win32.join(base, `.${segment}`);
    if (exists(dottedWin)) {
      return dottedWin.replace(/\\/g, "/");
    }
  }
  return undefined;
}

/** Greedy FS walk; leftover slug tokens stay hyphenated (session folder names). */
function decodeCursorPathFromTokens(
  base: string,
  tokens: string[],
  exists: (p: string) => boolean,
): string {
  let current = base;
  let i = 0;
  while (i < tokens.length) {
    let matched = false;
    for (let end = tokens.length; end > i; end -= 1) {
      const segment = tokens.slice(i, end).join("-");
      const next = joinPathSegment(current, segment, exists);
      if (!next) {
        continue;
      }
      current = next;
      i = end;
      matched = true;
      break;
    }
    if (!matched) {
      const tail = tokens.slice(i).join("-");
      if (tail) {
        current = joinSlugPath(current, tail);
      }
      break;
    }
  }
  return current.replace(/\\/g, "/");
}

function parseCursorSlugRoot(
  slug: string,
): { base: string; tailRaw: string } | undefined {
  const homeMatch = /^home-(.+)$/i.exec(slug);
  if (homeMatch) {
    const rest = homeMatch[1]!;
    const dash = rest.indexOf("-");
    if (dash <= 0) {
      return undefined;
    }
    return {
      base: posix.join("/home", rest.slice(0, dash)),
      tailRaw: rest.slice(dash + 1),
    };
  }
  const winMatch = /^([a-zA-Z])-users-(.+)$/i.exec(slug);
  if (winMatch) {
    const drive = winMatch[1]!.toUpperCase();
    const rest = winMatch[2]!;
    const dash = rest.indexOf("-");
    if (dash <= 0) {
      return undefined;
    }
    return {
      base: `${drive}:/Users/${rest.slice(0, dash)}`,
      tailRaw: rest.slice(dash + 1),
    };
  }
  const usersMatch = /^users-(.+)$/i.exec(slug);
  if (usersMatch) {
    const rest = usersMatch[1]!;
    const dash = rest.indexOf("-");
    if (dash <= 0) {
      return undefined;
    }
    return {
      base: posix.join("/Users", rest.slice(0, dash)),
      tailRaw: rest.slice(dash + 1),
    };
  }
  return undefined;
}

function fallbackDecodedPath(base: string, tailRaw: string): string {
  return joinSlugPath(base, tailRaw.replace(/-/g, "/")).replace(/\\/g, "/");
}

export function decodeCursorProjectSlug(
  slug: string,
  exists: (p: string) => boolean = existsSync,
): string | undefined {
  const root = parseCursorSlugRoot(slug);
  if (!root) {
    return undefined;
  }
  const useCache = exists === existsSync;
  if (useCache) {
    const hit = decodedSlugCache.get(slug);
    if (hit !== undefined) {
      return hit;
    }
  }
  const { base, tailRaw } = root;
  const tokens = tailRaw.split("-").filter(Boolean);
  const resolved = exists(base)
    ? decodeCursorPathFromTokens(base, tokens, exists)
    : fallbackDecodedPath(base, tailRaw);
  if (useCache) {
    decodedSlugCache.set(slug, resolved);
  }
  return resolved;
}

const STRIP_XML_TAGS = /<\/?[a-zA-Z0-9_-]+[^>]*>/g;

/** First line of user text, stripped of common agent wrapper tags. */
export function titleFromUserText(text: string, maxLen = 120): string {
  let t = text.replace(STRIP_XML_TAGS, " ").replace(/\s+/g, " ").trim();
  const userQuery = /<user_query>\s*([\s\S]*?)\s*<\/user_query>/i.exec(text);
  if (userQuery?.[1]) {
    t = userQuery[1].replace(STRIP_XML_TAGS, " ").replace(/\s+/g, " ").trim();
  }
  if (!t) {
    return "Untitled session";
  }
  const firstLine = t.split("\n").find((l) => l.trim().length > 0) ?? t;
  if (firstLine.length <= maxLen) {
    return firstLine;
  }
  return `${firstLine.slice(0, maxLen - 1)}…`;
}

const FILE_EDIT_TOOL_NAMES = new Set([
  "Write",
  "Edit",
  "StrReplace",
  "search_replace",
  "MultiEdit",
  "Apply",
  "apply_patch",
  "write_file",
  "edit_file",
]);

function parseToolArguments(raw: unknown): Record<string, unknown> | undefined {
  if (raw == null) {
    return undefined;
  }
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function pathFromToolInput(
  args: Record<string, unknown> | undefined,
): string | undefined {
  if (!args) {
    return undefined;
  }
  const keys = ["path", "file_path", "filePath", "target_file", "relative_path"];
  for (const key of keys) {
    const v = args[key];
    if (typeof v === "string" && v.length > 0) {
      return expandTilde(v);
    }
  }
  return undefined;
}

function countPatchLines(patch: string): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const line of patch.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) {
      additions += 1;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      deletions += 1;
    }
  }
  return { additions, deletions };
}

function filePathsFromPatch(patch: string): string[] {
  const paths: string[] = [];
  const re = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(patch)) !== null) {
    const fp = m[1];
    if (fp) {
      paths.push(fp.trim());
    }
  }
  return paths;
}

function operationFromPatchHeader(patch: string, filePath: string): FileChangeRecord["operation"] {
  if (patch.includes(`*** Delete File: ${filePath}`)) {
    return "delete";
  }
  if (patch.includes(`*** Add File: ${filePath}`)) {
    return "create";
  }
  return "edit";
}

/** Collect file-change candidates from normalized tool calls on a turn. */
export function fileChangesFromToolCalls(
  turnIndex: number,
  toolCalls: ToolCallRecord[] | undefined,
  timestamp?: string,
): FileChangeRecord[] {
  if (!toolCalls?.length) {
    return [];
  }
  const out: FileChangeRecord[] = [];

  for (const call of toolCalls) {
    if (!FILE_EDIT_TOOL_NAMES.has(call.name)) {
      continue;
    }
    const parsedArgs = parseToolArguments(call.argumentsJson);

    if (call.name === "apply_patch") {
      const patch =
        typeof parsedArgs?.patch === "string"
          ? parsedArgs.patch
          : typeof parsedArgs?.input === "string"
            ? parsedArgs.input
            : "";
      if (!patch) {
        continue;
      }
      const { additions, deletions } = countPatchLines(patch);
      for (const fp of filePathsFromPatch(patch)) {
        out.push({
          filePath: expandTilde(fp),
          operation: operationFromPatchHeader(patch, fp),
          additions,
          deletions,
          timestamp,
          turnIndex,
        });
      }
      continue;
    }

    const fp = pathFromToolInput(parsedArgs);
    if (!fp) {
      continue;
    }
    const contents = parsedArgs?.contents ?? parsedArgs?.new_string ?? parsedArgs?.content;
    const oldStr = parsedArgs?.old_string;
    let additions = 0;
    let deletions = 0;
    if (call.name === "Write" || call.name === "write_file") {
      additions =
        typeof contents === "string" ? contents.split("\n").length : 1;
    } else if (typeof oldStr === "string" || typeof contents === "string") {
      const a = typeof contents === "string" ? contents.split("\n").length : 0;
      const d = typeof oldStr === "string" ? oldStr.split("\n").length : 0;
      additions = a;
      deletions = d;
    } else {
      additions = 1;
    }

    const operation: FileChangeRecord["operation"] =
      call.name === "Write" || call.name === "write_file" ? "create" : "edit";

    out.push({
      filePath: fp,
      operation,
      additions,
      deletions,
      timestamp,
      turnIndex,
    });
  }

  return out;
}

/** Merge assistant text chunks in a single turn. */
export function mergeAssistantText(existing: string | undefined, next: string): string {
  const a = existing?.trim() ?? "";
  const b = next.trim();
  if (!a) {
    return b;
  }
  if (!b) {
    return a;
  }
  if (a.includes(b)) {
    return a;
  }
  return `${a}\n\n${b}`;
}