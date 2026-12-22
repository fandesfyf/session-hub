/** Deep-search style multi-term match (space = AND, ` OR ` splits alternatives, `NOT ` prefix). */
export function lineMatchesDeepQuery(line: string, query: string): boolean {
  const hay = line.toLowerCase();
  const trimmed = query.trim();
  if (!trimmed) {
    return false;
  }

  const orGroups = trimmed.split(/\s+OR\s+/i);
  if (orGroups.length > 1) {
    return orGroups.some((group) => andTermsMatch(hay, group));
  }
  return andTermsMatch(hay, trimmed);
}

function andTermsMatch(hay: string, group: string): boolean {
  const parts = group.trim().split(/\s+/).filter(Boolean);
  for (const part of parts) {
    if (/^not:/i.test(part) || /^NOT$/i.test(part)) {
      continue;
    }
    const not = /^not:/i.test(part);
    const term = not ? part.replace(/^not:/i, "").trim() : part;
    if (!term) {
      continue;
    }
    const found = hay.includes(term.toLowerCase());
    if (not ? found : !found) {
      return false;
    }
  }
  return parts.length > 0;
}

export interface GrepPattern {
  kind: "literal" | "regex";
  test: (line: string) => boolean;
}

export function compileGrepPattern(pattern: string): GrepPattern {
  const trimmed = pattern.trim();
  const slash = /^\/(.+)\/([dgimsuvy]*)$/.exec(trimmed);
  if (slash) {
    try {
      const re = new RegExp(slash[1]!, slash[2]);
      return { kind: "regex", test: (line) => re.test(line) };
    } catch {
      // fall through to literal
    }
  }
  const lit = trimmed.toLowerCase();
  return { kind: "literal", test: (line) => line.toLowerCase().includes(lit) };
}

export function snippetAround(line: string, maxLen = 240): string {
  if (line.length <= maxLen) {
    return line;
  }
  return `${line.slice(0, maxLen)}…`;
}