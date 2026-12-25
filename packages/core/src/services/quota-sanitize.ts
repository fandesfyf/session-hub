const FORBIDDEN_KEY = /token|secret|password|authorization|cookie|bearer|jwt|apikey|api_key|refresh/i;

function redactDeep(value: unknown, depth = 0): unknown {
  if (depth > 12) {
    return "[truncated]";
  }
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((v) => redactDeep(v, depth + 1));
  }
  if (typeof value !== "object") {
    if (typeof value === "string" && value.length > 500) {
      return `${value.slice(0, 80)}…`;
    }
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEY.test(k)) {
      continue;
    }
    out[k] = redactDeep(v, depth + 1);
  }
  return out;
}

/** JSON for `quota_snapshots.raw_json` — strips credential-shaped keys recursively. */
export function sanitizeQuotaPayloadForStorage(payload: Record<string, unknown>): string {
  return JSON.stringify(redactDeep(payload));
}