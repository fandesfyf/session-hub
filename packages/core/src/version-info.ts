/** Display fields for extension / daemon build metadata (settings UI). */
export interface VersionTriple {
  version: string;
  commit?: string;
  buildDate?: string;
}

/** `0.1.4 · 2026-12-28 10:25 · 807425f8` */
export function formatVersionDisplay(info: VersionTriple): string {
  const parts: string[] = [info.version];
  if (info.buildDate) {
    parts.push(info.buildDate);
  }
  const commit = info.commit?.trim();
  if (commit && commit !== "unknown") {
    parts.push(commit);
  }
  return parts.join(" · ");
}

/** True when both sides have version (and commit when both present) but they differ. */
export function versionsMismatch(
  extension: VersionTriple,
  daemon: VersionTriple,
): boolean {
  if (!extension.version || !daemon.version) {
    return false;
  }
  if (extension.version !== daemon.version) {
    return true;
  }
  const a = extension.commit?.trim();
  const b = daemon.commit?.trim();
  if (!a || !b || a === "unknown" || b === "unknown") {
    return false;
  }
  return a !== b;
}