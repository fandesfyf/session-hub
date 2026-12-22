import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Convert platform path separators to POSIX `/`. */
export function toPosixPath(filePath: string): string {
  if (filePath.includes("\\")) {
    return filePath.replace(/\\/g, "/");
  }
  return filePath;
}

function expandHome(filePath: string): string {
  if (filePath === "~") {
    return os.homedir();
  }
  if (filePath.startsWith("~/") || filePath.startsWith("~\\")) {
    return path.join(os.homedir(), filePath.slice(2));
  }
  return filePath;
}

/**
 * Normalize a file path for indexing and matching: expand `~`, resolve against `cwd`,
 * optional `realpath` when the path exists, always return POSIX separators.
 */
export function normalizeFilePath(filePath: string, cwd?: string): string {
  const trimmed = filePath.trim();
  if (!trimmed) {
    return "";
  }
  const expanded = expandHome(trimmed);
  const base = cwd ?? process.cwd();
  const resolved = path.isAbsolute(expanded)
    ? path.normalize(expanded)
    : path.resolve(base, expanded);

  let finalPath = resolved;
  try {
    if (fs.existsSync(resolved)) {
      finalPath = fs.realpathSync.native(resolved);
    }
  } catch {
    finalPath = path.normalize(resolved);
  }

  return toPosixPath(finalPath);
}

function normalizeQueryForMatch(query: string): string {
  const expanded = expandHome(query.trim());
  const posix = toPosixPath(expanded.replace(/\\/g, "/"));
  return posix.toLowerCase();
}

/**
 * Case-insensitive match: full absolute path substring, trailing relative segment,
 * or filename substring.
 */
export function matchesFileQuery(
  normalizedPath: string,
  query: string,
): boolean {
  const q = query.trim();
  if (!q) {
    return true;
  }

  const pathLower = normalizedPath.toLowerCase();
  const qLower = normalizeQueryForMatch(q);

  if (pathLower.includes(qLower)) {
    return true;
  }

  const fileName = normalizedPath.split("/").pop() ?? "";
  if (fileName.toLowerCase().includes(qLower)) {
    return true;
  }

  if (qLower.includes("/")) {
    const resolvedQuery = normalizeFilePath(q);
    if (resolvedQuery && pathLower === resolvedQuery.toLowerCase()) {
      return true;
    }
    if (pathLower.endsWith(`/${qLower}`) || pathLower.endsWith(qLower)) {
      return true;
    }
  }

  return false;
}