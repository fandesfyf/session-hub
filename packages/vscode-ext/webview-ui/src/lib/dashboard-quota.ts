/** Webview-side quota parsing (Codex legacy + live fetch payloads). */

export type QuotaDisplayWindow = {
  id: string;
  label: string;
  usedPct?: number;
  remainingPct?: number;
  resetsAt?: string;
  windowMinutes?: number;
};

export type QuotaDisplayMeta = {
  status?: string;
  planLabel?: string;
  message?: string;
  windows: QuotaDisplayWindow[];
};

export function quotaUsedPctFromSnapshot(snapshot: {
  used_pct?: number;
  raw_json: string;
}): number | undefined {
  if (snapshot.used_pct !== undefined && snapshot.used_pct !== null) {
    return snapshot.used_pct;
  }
  const meta = parseQuotaDisplayMeta(snapshot.raw_json);
  const primary = meta.windows[0];
  return primary?.usedPct;
}

export function parseQuotaDisplayMeta(rawJson: string): QuotaDisplayMeta {
  try {
    const raw = JSON.parse(rawJson) as {
      status?: string;
      planLabel?: string;
      message?: string;
      note?: string;
      membershipType?: string;
      windows?: QuotaDisplayWindow[];
      primary?: { used_percent?: number; usedPercent?: number } | null;
      rate_limits?: {
        primary?: {
          used_percent?: number;
          usedPercent?: number;
          resets_at?: string;
          resetsAt?: string;
          limit_window_seconds?: number;
        };
        secondary?: {
          used_percent?: number;
          usedPercent?: number;
          resets_at?: string;
          resetsAt?: string;
          limit_window_seconds?: number;
        };
      };
    };
    const windows: QuotaDisplayWindow[] = Array.isArray(raw.windows)
      ? raw.windows
      : [];
    const pushLegacyWindow = (
      id: string,
      label: string,
      entry:
        | {
            used_percent?: number;
            usedPercent?: number;
            resets_at?: string;
            resetsAt?: string;
            limit_window_seconds?: number;
          }
        | undefined
        | null,
    ) => {
      if (entry == null || typeof entry !== "object") {
        return;
      }
      const used = entry.used_percent ?? entry.usedPercent;
      if (typeof used !== "number" || !Number.isFinite(used)) {
        return;
      }
      const usedPct = used >= 0 && used <= 1 ? Math.round(used * 1000) / 10 : used;
      windows.push({
        id,
        label,
        usedPct,
        remainingPct: Math.min(100, Math.max(0, 100 - usedPct)),
        ...(entry.resets_at ?? entry.resetsAt
          ? { resetsAt: entry.resets_at ?? entry.resetsAt }
          : {}),
        ...(typeof entry.limit_window_seconds === "number"
          ? { windowMinutes: Math.round(entry.limit_window_seconds / 60) }
          : {}),
      });
    };
    if (windows.length === 0) {
      pushLegacyWindow("primary", "主窗口", raw.primary ?? raw.rate_limits?.primary);
      const secondaryEntry =
        raw.rate_limits?.secondary ??
        (raw as { secondary?: QuotaDisplayWindow }).secondary;
      pushLegacyWindow("secondary", "次窗口", secondaryEntry as
        | {
            used_percent?: number;
            usedPercent?: number;
            resets_at?: string;
            resetsAt?: string;
            limit_window_seconds?: number;
          }
        | undefined);
    }
    const planLabel =
      raw.planLabel ??
      (typeof raw.membershipType === "string" ? raw.membershipType : undefined);
    return {
      ...(raw.status ? { status: raw.status } : {}),
      ...(planLabel ? { planLabel } : {}),
      ...(raw.message
        ? { message: raw.message }
        : raw.note
          ? { message: raw.note }
          : {}),
      windows,
    };
  } catch {
    return { windows: [] };
  }
}

/** Short footnote when Codex snapshot exists but carries no usable used %. */
export function codexQuotaMissingPctNote(rawJson: string): string | undefined {
  const meta = parseQuotaDisplayMeta(rawJson);
  if (meta.windows.length > 0 && meta.windows.some((w) => w.usedPct !== undefined)) {
    return undefined;
  }
  if (meta.message) {
    return meta.message;
  }
  try {
    const raw = JSON.parse(rawJson) as {
      primary?: unknown;
      rate_limits?: unknown;
    };
    if (raw.primary === null && raw.rate_limits == null) {
      return "本机会话索引中的额度快照未包含已用百分比（primary 为空）";
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function paceMarkerPct(window: QuotaDisplayWindow): number | undefined {
  if (!window.resetsAt || !window.windowMinutes || window.windowMinutes <= 0) {
    return undefined;
  }
  const reset = Date.parse(window.resetsAt);
  if (!Number.isFinite(reset)) {
    return undefined;
  }
  const windowMs = window.windowMinutes * 60 * 1000;
  const start = reset - windowMs;
  const elapsed = Date.now() - start;
  if (elapsed < 0 || elapsed > windowMs) {
    return undefined;
  }
  return Math.min(100, Math.max(0, (elapsed / windowMs) * 100));
}

export function formatQuotaAge(recordedAt: string): string {
  const t = Date.parse(recordedAt);
  if (!Number.isFinite(t)) {
    return "—";
  }
  const mins = Math.floor((Date.now() - t) / 60_000);
  if (mins < 1) {
    return "刚刚更新";
  }
  if (mins < 60) {
    return `${mins} 分钟前`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return `${hours} 小时前`;
  }
  return new Date(t).toLocaleString();
}

export function countdownToReset(resetsAt: string): string {
  const t = Date.parse(resetsAt);
  if (!Number.isFinite(t)) {
    return "";
  }
  const sec = Math.max(0, Math.floor((t - Date.now()) / 1000));
  if (sec < 60) {
    return `${sec} 秒后重置`;
  }
  const m = Math.floor(sec / 60);
  if (m < 60) {
    return `${m} 分钟后重置`;
  }
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm > 0 ? `${h} 小时 ${rm} 分钟后重置` : `${h} 小时后重置`;
}