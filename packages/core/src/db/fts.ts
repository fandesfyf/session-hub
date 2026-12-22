/**
 * Escape a user query for FTS5 MATCH (trigram). Wraps as a quoted phrase and
 * neutralizes operators so malformed syntax does not abort the search.
 */
export function escapeFts5Match(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return '""';
  }
  // Drop bare FTS5 operators; trigram still matches remaining text.
  const neutralized = trimmed
    .replace(/["*]/g, " ")
    .replace(/\b(AND|OR|NOT|NEAR)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (neutralized.length === 0) {
    return '""';
  }
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/** LIKE pattern with % wildcards around literal (escape % and _). */
export function likePatternContains(literal: string): string {
  const escaped = literal.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  return `%${escaped}%`;
}