/** Webview-side Codex quota parsing (mirrors core `quota-from-raw` shape). */

export function quotaUsedPctFromSnapshot(snapshot: {
  used_pct?: number;
  raw_json: string;
}): number | undefined {
  if (snapshot.used_pct !== undefined && snapshot.used_pct !== null) {
    return snapshot.used_pct;
  }
  try {
    const raw = JSON.parse(snapshot.raw_json) as {
      primary?: { used_percent?: number; usedPercent?: number } | null;
      rate_limits?: { primary?: { used_percent?: number; usedPercent?: number } };
    };
    const primary = raw.primary ?? raw.rate_limits?.primary;
    if (primary == null || typeof primary !== "object") {
      return undefined;
    }
    const used = primary.used_percent ?? primary.usedPercent;
    if (typeof used === "number" && Number.isFinite(used)) {
      return used;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** Short footnote when Codex snapshot exists but carries no usable used %. */
export function codexQuotaMissingPctNote(rawJson: string): string | undefined {
  try {
    const raw = JSON.parse(rawJson) as {
      primary?: unknown;
      rate_limits?: unknown;
    };
    const pct = quotaUsedPctFromSnapshot({ raw_json: rawJson });
    if (pct !== undefined) return undefined;
    if (raw.primary === null && raw.rate_limits == null) {
      return "本机会话索引中的额度快照未包含已用百分比（primary 为空）";
    }
    if (raw.primary === null) {
      return "额度窗口 primary 为空，无法推算已用百分比";
    }
  } catch {
    return undefined;
  }
  return undefined;
}