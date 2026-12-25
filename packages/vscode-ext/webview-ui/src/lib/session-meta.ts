import type { ProviderId, SessionDetailMeta, SessionId } from "../types.js";

export function shortSessionId(sessionId: SessionId): string {
  const raw = sessionId.split(":")[1] ?? sessionId;
  return raw.length > 8 ? `${raw.slice(0, 6)}…` : raw;
}

export function formatWallTime(iso?: string): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  } catch {
    return iso;
  }
}

/** Wall-clock label for UI; omits placeholder when missing. */
export function formatWallTimeLabel(iso?: string): string | undefined {
  if (!iso?.trim()) return undefined;
  const label = formatWallTime(iso);
  return label === "—" ? undefined : label;
}

export function formatDurationMs(ms?: number): string {
  if (!ms || ms < 0) return "—";
  const totalMin = Math.floor(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function durationFromMeta(meta: SessionDetailMeta | null, _turnCount?: number): string {
  if (meta?.durationMs) return formatDurationMs(meta.durationMs);
  if (meta?.startTime && meta?.lastModified) {
    const a = Date.parse(meta.startTime);
    const b = Date.parse(meta.lastModified);
    if (!Number.isNaN(a) && !Number.isNaN(b) && b >= a) {
      return formatDurationMs(b - a);
    }
  }
  return "—";
}

export function providerDisplayName(provider?: ProviderId): string {
  if (!provider) return "";
  const map: Record<ProviderId, string> = {
    cursor: "cursor",
    codex: "codex",
    claude: "claude",
    antigravity: "antigravity",
    grok: "grok",
  };
  return map[provider];
}

export function isRecent(iso: string, withinMs = 60 * 60 * 1000): boolean {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return false;
  return Date.now() - t <= withinMs;
}

export function normalizePath(p: string): string {
  return p.replace(/\\/g, "/").replace(/\/+$/, "");
}

export function isCurrentWorkspace(path: string, currentWorkspace?: string): boolean {
  if (!currentWorkspace?.trim()) return false;
  return normalizePath(path) === normalizePath(currentWorkspace);
}