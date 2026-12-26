import type { ProviderId } from "../types.js";
import { uiLocale } from "./i18n.js";

export type QuotaLocale = "zh-CN" | "en";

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

/** Format billing-cycle / window reset countdown (i18n-aware). */
export function formatResetCountdown(
  resetsAt: string,
  nowMs: number = Date.now(),
  locale: QuotaLocale = uiLocale(),
): string {
  const end = Date.parse(resetsAt);
  if (!Number.isFinite(end)) {
    return "";
  }
  const sec = Math.max(0, Math.floor((end - nowMs) / 1000));
  if (sec < 60) {
    return dictReset(locale, "soon");
  }
  const totalM = Math.floor(sec / 60);
  const totalH = Math.floor(totalM / 60);
  const remM = totalM % 60;

  if (totalH >= 24) {
    const days = Math.floor(totalH / 24);
    const hours = totalH % 24;
    if (hours > 0) {
      return dictReset(locale, "daysHours", { d: days, h: hours });
    }
    return dictReset(locale, "days", { d: days });
  }
  if (totalH >= 1) {
    if (remM > 0) {
      return dictReset(locale, "hoursMinutes", { h: totalH, m: remM });
    }
    return dictReset(locale, "hours", { h: totalH });
  }
  return dictReset(locale, "minutes", { m: totalM });
}

function dictReset(
  locale: QuotaLocale,
  kind: string,
  vars?: Record<string, string | number>,
): string {
  const en: Record<string, string> = {
    soon: "Resets soon",
    daysHours: "Resets in {d}d {h}h",
    days: "Resets in {d}d",
    hoursMinutes: "Resets in {h}h {m}m",
    hours: "Resets in {h}h",
    minutes: "Resets in {m}m",
  };
  const zh: Record<string, string> = {
    soon: "即将重置",
    daysHours: "{d} 天 {h} 小时后重置",
    days: "{d} 天后重置",
    hoursMinutes: "{h} 小时 {m} 分钟后重置",
    hours: "{h} 小时后重置",
    minutes: "{m} 分钟后重置",
  };
  let text = (locale === "zh-CN" ? zh : en)[kind] ?? kind;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function countdownToReset(resetsAt: string): string {
  return formatResetCountdown(resetsAt);
}

/** Providers with live quota windows sort before empty / unsupported cards. */
export function quotaProviderSortRank(
  snapshot: { raw_json: string } | undefined,
): number {
  const meta = snapshot ? parseQuotaDisplayMeta(snapshot.raw_json) : null;
  const status = meta?.status ?? (snapshot ? "ok" : "not_logged_in");
  const hasWindows = (meta?.windows ?? []).length > 0;
  if (hasWindows || status === "ok") {
    return 0;
  }
  if (status === "error" || status === "disabled") {
    return 1;
  }
  return 2;
}

export function sortQuotaProviderIds(
  ids: readonly ProviderId[],
  getSnapshot: (id: ProviderId) => { raw_json: string } | undefined,
): ProviderId[] {
  return [...ids].sort((a, b) => {
    const ra = quotaProviderSortRank(getSnapshot(a));
    const rb = quotaProviderSortRank(getSnapshot(b));
    if (ra !== rb) {
      return ra - rb;
    }
    return ids.indexOf(a) - ids.indexOf(b);
  });
}