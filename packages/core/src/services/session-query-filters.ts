import { likePatternContains } from "../db/fts.js";

/** Normalize optional ISO timestamp bounds (inclusive). */
export function parseInclusiveIsoBound(
  value: string,
  kind: "since" | "until",
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) {
    return undefined;
  }
  if (kind === "since") {
    return new Date(ms).toISOString();
  }
  return new Date(ms).toISOString();
}

export function modelFilterLikePattern(modelNeedle: string): string {
  return likePatternContains(modelNeedle.toLowerCase());
}

/** Case-insensitive substring match on session models_used JSON or a message model field. */
export function matchesModelNeedle(
  modelsUsedJson: string | null | undefined,
  messageModel: string | null | undefined,
  needle: string,
): boolean {
  const n = needle.trim().toLowerCase();
  if (!n) {
    return true;
  }
  const hay = (modelsUsedJson ?? "").toLowerCase();
  if (hay.includes(n)) {
    return true;
  }
  return (messageModel ?? "").toLowerCase().includes(n);
}

const ERROR_NEEDLES = [
  "error",
  "interrupted",
  '"iserror":true',
  "turn interrupted",
  "turn.failed",
  "mcp error",
] as const;

export function textIndicatesError(text: string): boolean {
  const hay = text.toLowerCase();
  return ERROR_NEEDLES.some((n) => hay.includes(n));
}

/** Heuristic: tool name appears in a JSONL line (tool call / result payloads). */
export function lineReferencesToolName(line: string, toolName: string): boolean {
  const name = toolName.trim();
  if (!name) {
    return true;
  }
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`"name"\\s*:\\s*"${escaped}"`, "i"),
    new RegExp(`"tool_?name"\\s*:\\s*"${escaped}"`, "i"),
    new RegExp(`\\b${escaped}\\b`, "i"),
  ];
  return patterns.some((re) => re.test(line));
}

export function sqlSessionHasErrorFilter(hasError: boolean): {
  sql: string;
  bind: boolean;
} {
  const exists = `EXISTS (
    SELECT 1 FROM messages m_err
    WHERE m_err.session_id = s.session_id
      AND (
        LOWER(m_err.text) LIKE '%error%' ESCAPE '\\'
        OR LOWER(m_err.text) LIKE '%interrupted%' ESCAPE '\\'
        OR m_err.text LIKE '%"isError":true%'
        OR LOWER(m_err.text) LIKE '%turn interrupted%' ESCAPE '\\'
      )
  )`;
  return {
    sql: hasError ? exists : `NOT ${exists}`,
    bind: hasError,
  };
}