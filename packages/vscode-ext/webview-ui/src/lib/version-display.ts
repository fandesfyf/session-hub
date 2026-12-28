/** Mirrors `@session-hub/core` `formatVersionDisplay` for the webview bundle. */
export function formatVersionDisplay(info: {
  version: string;
  commit?: string;
  buildDate?: string;
}): string {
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