import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import Database from "better-sqlite3";

import type { PrimaryProviderId, QuotaSnapshot } from "../types.js";
import {
  lookupCursorMembershipSnapshot,
} from "../providers/cursor-composer.js";
import { defaultCursorStateVscdbPath } from "../providers/cursor-composer.js";
import {
  quotaResetsAtFromRateLimits,
  quotaUsedPctFromRateLimits,
} from "./quota-from-raw.js";
import {
  DEFAULT_QUOTA_FETCH_PROVIDERS,
  type ProviderQuotaResult,
  type QuotaFetchProvidersConfig,
  QUOTA_PROVIDER_ORDER,
  type QuotaWindowSnapshot,
} from "./quota-fetch-types.js";
import {
  providerResultFromCodexRateLimits,
  windowsFromCodexRateLimits,
  codexRateLimitsHasUsableWindow,
  unwrapCodexRateLimits,
} from "./quota-codex-rate-limits.js";
import { loadLatestCodexRolloutRateLimits } from "./quota-codex-local.js";
import {
  createQuotaFetch,
  isCursorEncryptedCredential,
  looksLikeJwt,
  quotaFetchInit,
  type QuotaFetchFn,
} from "./quota-fetch-http.js";
import { sanitizeQuotaPayloadForStorage } from "./quota-sanitize.js";

export type { ProviderQuotaResult, QuotaFetchProvidersConfig };
export { DEFAULT_QUOTA_FETCH_PROVIDERS, QUOTA_PROVIDER_ORDER };

function nowIso(): string {
  return new Date().toISOString();
}

function pctFromUsed(used: unknown): number | undefined {
  if (typeof used !== "number" || !Number.isFinite(used)) {
    return undefined;
  }
  if (used >= 0 && used <= 1) {
    return Math.round(used * 1000) / 10;
  }
  if (used >= 0 && used <= 100) {
    return Math.round(used * 10) / 10;
  }
  return undefined;
}

function remainingFromUsedPct(usedPct: number | undefined): number | undefined {
  if (usedPct === undefined) {
    return undefined;
  }
  return Math.min(100, Math.max(0, Math.round((100 - usedPct) * 10) / 10));
}

function parseResetsAt(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) {
    return undefined;
  }
  const t = Date.parse(raw);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

function windowMinutesFromSeconds(sec: unknown): number | undefined {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec <= 0) {
    return undefined;
  }
  return Math.round(sec / 60);
}

function failResult(
  provider: PrimaryProviderId,
  status: ProviderQuotaResult["status"],
  message: string,
  extra?: Partial<ProviderQuotaResult>,
): ProviderQuotaResult {
  return {
    provider,
    status,
    windows: [],
    message,
    recordedAt: nowIso(),
    ...extra,
  };
}

function authFileExists(paths: string[]): boolean {
  return paths.some((p) => {
    try {
      return fs.existsSync(p) && fs.statSync(p).isFile();
    } catch {
      return false;
    }
  });
}

function readJsonFile(path: string): unknown {
  return JSON.parse(fs.readFileSync(path, "utf8")) as unknown;
}

function readCursorItemString(key: string, dbPath = defaultCursorStateVscdbPath()): string | undefined {
  try {
    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    const row = db
      .prepare("SELECT value FROM ItemTable WHERE key = ?")
      .get(key) as { value: Buffer | string } | undefined;
    db.close();
    if (!row?.value) {
      return undefined;
    }
    const s =
      typeof row.value === "string"
        ? row.value
        : row.value.toString("utf8");
    return s.trim() || undefined;
  } catch {
    return undefined;
  }
}

async function fetchJson(
  fetchImpl: QuotaFetchFn,
  url: string,
  init: RequestInit,
): Promise<{ ok: true; data: unknown } | { ok: false; status?: number; error: string }> {
  try {
    const res = await fetchImpl(url, init);
    const text = await res.text();
    let data: unknown = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error:
          res.status === 401 || res.status === 403
            ? "凭据已过期或未授权"
            : "接口暂不可用",
      };
    }
    return { ok: true, data };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/timeout|aborted/i.test(msg)) {
      return { ok: false, error: "请求超时" };
    }
    return { ok: false, error: "网络不可用" };
  }
}

function buildWindowsFromCodexWham(body: unknown): {
  windows: QuotaWindowSnapshot[];
  planLabel?: string;
  primaryRateLimits?: unknown;
} {
  const root = body as Record<string, unknown>;
  const rateLimit = (root.rate_limit ?? root.rateLimit) as
    | Record<string, unknown>
    | undefined;
  const planLabel =
    typeof root.plan_type === "string"
      ? root.plan_type
      : typeof root.planType === "string"
        ? root.planType
        : undefined;

  const windows: QuotaWindowSnapshot[] = [];
  const pushWindow = (
    id: string,
    label: string,
    w: Record<string, unknown> | undefined,
  ) => {
    if (!w) {
      return;
    }
    const usedPct =
      pctFromUsed(w.used_percent) ??
      pctFromUsed(w.usedPercent) ??
      pctFromUsed(w.utilization);
    const resetsAt =
      parseResetsAt(w.reset_at) ??
      parseResetsAt(w.resetsAt) ??
      parseResetsAt(w.resetAt);
    const windowMinutes =
      windowMinutesFromSeconds(w.limit_window_seconds) ??
      (typeof w.windowDurationMins === "number" ? w.windowDurationMins : undefined);
    if (usedPct === undefined && !resetsAt) {
      return;
    }
    windows.push({
      id,
      label,
      ...(usedPct !== undefined ? { usedPct, remainingPct: remainingFromUsedPct(usedPct) } : {}),
      ...(resetsAt ? { resetsAt } : {}),
      ...(windowMinutes !== undefined ? { windowMinutes } : {}),
    });
  };

  pushWindow(
    "primary",
    "主窗口",
    rateLimit?.primary_window as Record<string, unknown> | undefined,
  );
  pushWindow(
    "secondary",
    "次窗口",
    rateLimit?.secondary_window as Record<string, unknown> | undefined,
  );

  const primaryRateLimits =
    rateLimit != null
      ? {
          primary: rateLimit.primary_window ?? rateLimit.secondary_window,
          rate_limits: rateLimit,
        }
      : undefined;

  return { windows, planLabel, primaryRateLimits };
}

function buildWindowsFromClaudeUsage(body: unknown): QuotaWindowSnapshot[] {
  const root = body as Record<string, unknown>;
  const windows: QuotaWindowSnapshot[] = [];
  const specs: Array<{ key: string; id: string; label: string; minutes?: number }> = [
    { key: "five_hour", id: "five_hour", label: "5 小时", minutes: 300 },
    { key: "seven_day", id: "seven_day", label: "7 天", minutes: 7 * 24 * 60 },
  ];
  for (const spec of specs) {
    const w = root[spec.key] as Record<string, unknown> | undefined;
    if (!w) {
      continue;
    }
    const usedPct = pctFromUsed(w.utilization) ?? pctFromUsed(w.used_percent);
    const resetsAt =
      parseResetsAt(w.resets_at) ??
      parseResetsAt(w.resetsAt);
    if (usedPct === undefined && !resetsAt) {
      continue;
    }
    windows.push({
      id: spec.id,
      label: spec.label,
      ...(usedPct !== undefined ? { usedPct, remainingPct: remainingFromUsedPct(usedPct) } : {}),
      ...(resetsAt ? { resetsAt } : {}),
      ...(spec.minutes !== undefined ? { windowMinutes: spec.minutes } : {}),
    });
  }
  return windows;
}

function buildWindowsFromCursorUsage(body: unknown): QuotaWindowSnapshot[] {
  const root = body as Record<string, unknown>;
  const windows: QuotaWindowSnapshot[] = [];
  const candidates = [
    root,
    root.usage as Record<string, unknown>,
    root.data as Record<string, unknown>,
  ].filter(Boolean);
  for (const c of candidates) {
    if (!c || typeof c !== "object") {
      continue;
    }
    for (const [id, raw] of Object.entries(c)) {
      if (raw == null || typeof raw !== "object") {
        continue;
      }
      const w = raw as Record<string, unknown>;
      const usedPct =
        pctFromUsed(w.usedPercentage) ??
        pctFromUsed(w.used_percent) ??
        pctFromUsed(w.percentUsed);
      const resetsAt = parseResetsAt(w.resetDate) ?? parseResetsAt(w.resetsAt);
      if (usedPct === undefined && !resetsAt) {
        continue;
      }
      windows.push({
        id,
        label: id,
        ...(usedPct !== undefined ? { usedPct, remainingPct: remainingFromUsedPct(usedPct) } : {}),
        ...(resetsAt ? { resetsAt } : {}),
      });
    }
    if (windows.length > 0) {
      break;
    }
  }
  return windows;
}

export function providerQuotaResultToSnapshot(result: ProviderQuotaResult): QuotaSnapshot {
  const primary = result.windows[0];
  const payload: Record<string, unknown> = {
    status: result.status,
    source: "quota_fetch",
    ...(result.planLabel ? { planLabel: result.planLabel } : {}),
    ...(result.message ? { message: result.message } : {}),
    ...(result.reason ? { reason: result.reason } : {}),
    windows: result.windows,
  };

  if (result.provider === "codex" && result.windows.length > 0) {
    const primaryW = result.windows.find((w) => w.id === "primary") ?? primary;
    const secondaryW = result.windows.find((w) => w.id === "secondary");
    if (primaryW?.usedPct !== undefined) {
      payload.primary = {
        used_percent: primaryW.usedPct,
        ...(primaryW.resetsAt ? { resets_at: primaryW.resetsAt } : {}),
      };
    }
    payload.rate_limits = {
      ...(primaryW
        ? {
            primary: {
              ...(primaryW.usedPct !== undefined ? { used_percent: primaryW.usedPct } : {}),
              ...(primaryW.resetsAt ? { resets_at: primaryW.resetsAt } : {}),
              ...(primaryW.windowMinutes != null
                ? { limit_window_seconds: primaryW.windowMinutes * 60 }
                : {}),
            },
          }
        : {}),
      ...(secondaryW
        ? {
            secondary: {
              ...(secondaryW.usedPct !== undefined
                ? { used_percent: secondaryW.usedPct }
                : {}),
              ...(secondaryW.resetsAt ? { resets_at: secondaryW.resetsAt } : {}),
              ...(secondaryW.windowMinutes != null
                ? { limit_window_seconds: secondaryW.windowMinutes * 60 }
                : {}),
            },
          }
        : {}),
    };
  }
  if (result.provider === "cursor" && result.planLabel) {
    const membership = lookupCursorMembershipSnapshot();
    payload.membershipType = membership?.membershipType ?? result.planLabel;
    if (membership?.subscriptionStatus) {
      payload.subscriptionStatus = membership.subscriptionStatus;
    }
  }

  return {
    provider: result.provider,
    recordedAt: result.recordedAt,
    windowLabel: result.planLabel ?? primary?.label,
    usedPct: primary?.usedPct,
    resetsAt: primary?.resetsAt,
    rawJson: sanitizeQuotaPayloadForStorage(payload),
  };
}

export async function fetchCursorQuota(
  fetchImpl: QuotaFetchFn,
): Promise<ProviderQuotaResult> {
  const membership = lookupCursorMembershipSnapshot();
  const planLabel = membership?.membershipType;
  const access = readCursorItemString("cursorAuth/accessToken");

  if (!access && !planLabel) {
    return failResult("cursor", "not_logged_in", "未登录 Cursor", {
      reason: "missing_credentials",
    });
  }

  const envBearer =
    process.env.CURSOR_API_KEY?.trim() ||
    process.env.CURSOR_SESSION_TOKEN?.trim();
  const usableAccess =
    access && !isCursorEncryptedCredential(access)
      ? access
      : envBearer && (looksLikeJwt(envBearer) || envBearer.length > 20)
        ? envBearer
        : undefined;

  if (!usableAccess) {
    return {
      provider: "cursor",
      status: planLabel ? "error" : "not_logged_in",
      reason: access ? "encrypted_credentials" : "missing_credentials",
      planLabel,
      windows: [],
      message: planLabel
        ? access && isCursorEncryptedCredential(access)
          ? "本机套餐可读，但 Cursor 令牌经 Electron safeStorage 加密，守护进程无法解密；可设置 CURSOR_API_KEY 后重试"
          : "本机套餐可读，但缺少可拉取用量的访问令牌"
        : "未登录 Cursor",
      recordedAt: nowIso(),
    };
  }

  const headers: Record<string, string> = {};
  if (looksLikeJwt(usableAccess)) {
    headers.Authorization = `Bearer ${usableAccess}`;
  } else {
    headers.Cookie = `WorkosCursorSessionToken=${encodeURIComponent(usableAccess)}`;
  }

  const urls = [
    "https://www.cursor.com/api/usage",
    "https://cursor.com/api/usage",
  ];
  for (const url of urls) {
    const res = await fetchJson(fetchImpl, url, quotaFetchInit(headers));
    if (!res.ok) {
      continue;
    }
    const windows = buildWindowsFromCursorUsage(res.data);
    if (windows.length === 0) {
      continue;
    }
    return {
      provider: "cursor",
      status: "ok",
      planLabel,
      windows,
      recordedAt: nowIso(),
    };
  }

  return {
    provider: "cursor",
    status: "error",
    reason: "http_error",
    planLabel,
    windows: [],
    message: planLabel
      ? "套餐已识别，远程用量接口暂不可用"
      : "远程用量接口暂不可用",
    recordedAt: nowIso(),
  };
}

function claudeCredentialsPath(): string | undefined {
  const candidates = [
    join(homedir(), ".claude", ".credentials.json"),
    join(homedir(), ".claude", "credentials.json"),
    join(homedir(), ".config", "claude", "credentials.json"),
    join(homedir(), ".config", "claude", ".credentials.json"),
  ];
  return candidates.find((p) => {
    try {
      return fs.existsSync(p) && fs.statSync(p).isFile();
    } catch {
      return false;
    }
  });
}

export async function fetchClaudeQuota(
  fetchImpl: QuotaFetchFn,
): Promise<ProviderQuotaResult> {
  const credPath = claudeCredentialsPath();
  if (!credPath) {
    return failResult("claude", "not_logged_in", "未找到 Claude Code 登录凭据", {
      reason: "missing_credentials",
    });
  }

  let token: string | undefined;
  try {
    const parsed = readJsonFile(credPath) as Record<string, unknown>;
    const oauth = (parsed.claudeAiOauth ?? parsed.oauth) as
      | Record<string, unknown>
      | undefined;
    const t = oauth?.accessToken ?? oauth?.access_token ?? parsed.accessToken;
    token = typeof t === "string" ? t.trim() : undefined;
  } catch {
    return failResult("claude", "error", "无法读取 Claude 凭据文件", {
      reason: "parse_error",
    });
  }

  if (!token || !looksLikeJwt(token)) {
    return failResult("claude", "not_logged_in", "Claude 凭据无效或已过期", {
      reason: "missing_credentials",
    });
  }

  const res = await fetchJson(
    fetchImpl,
    "https://api.anthropic.com/api/oauth/usage",
    quotaFetchInit({
      Authorization: `Bearer ${token}`,
      "anthropic-beta": "oauth-2025-04-20",
    }),
  );
  if (!res.ok) {
    return failResult("claude", res.status === 401 ? "not_logged_in" : "error", res.error, {
      reason: res.status === 401 ? "missing_credentials" : "http_error",
    });
  }

  const windows = buildWindowsFromClaudeUsage(res.data);
  if (windows.length === 0) {
    return failResult("claude", "error", "用量响应无可用窗口", {
      reason: "parse_error",
    });
  }
  return {
    provider: "claude",
    status: "ok",
    windows,
    recordedAt: nowIso(),
  };
}

function codexAuthPaths(): string[] {
  const home =
    process.env.CODEX_HOME?.trim() || join(homedir(), ".codex");
  return [
    join(home, "auth.json"),
    join(home, "sessions", "auth.json"),
    join(homedir(), ".config", "codex", "auth.json"),
  ];
}

function codexOkFromLocalRollout(message: string): ProviderQuotaResult | undefined {
  const local = loadLatestCodexRolloutRateLimits();
  if (!local) {
    return undefined;
  }
  const { windows, usedPct, resetsAt } = providerResultFromCodexRateLimits({
    limits: local.limits,
    recordedAt: local.recordedAt,
    message,
  });
  if (windows.length === 0) {
    return undefined;
  }
  void usedPct;
  void resetsAt;
  return {
    provider: "codex",
    status: "ok",
    message,
    windows,
    recordedAt: local.recordedAt,
  };
}

export async function fetchCodexQuota(
  fetchImpl: QuotaFetchFn,
): Promise<ProviderQuotaResult> {
  let token: string | undefined;
  for (const p of codexAuthPaths()) {
    try {
      if (!fs.existsSync(p)) {
        continue;
      }
      const parsed = readJsonFile(p) as Record<string, unknown>;
      const t =
        parsed.access_token ??
        parsed.accessToken ??
        (parsed.tokens as Record<string, unknown> | undefined)?.access_token;
      if (typeof t === "string" && looksLikeJwt(t.trim())) {
        token = t.trim();
        break;
      }
    } catch {
      /* try next */
    }
  }

  if (!token) {
    const local = codexOkFromLocalRollout("来自本机 Codex rollout 的额度快照（无 auth.json）");
    if (local) {
      return local;
    }
    return failResult("codex", "not_logged_in", "Codex CLI 未登录（无 auth.json），且未找到含 rate_limits 的 rollout", {
      reason: "missing_credentials",
    });
  }

  const res = await fetchJson(
    fetchImpl,
    "https://chatgpt.com/backend-api/wham/usage",
    quotaFetchInit({
      Authorization: `Bearer ${token}`,
    }),
  );
  if (!res.ok) {
    const local = codexOkFromLocalRollout(
      "远程用量不可用，已回退本机 Codex rollout 快照",
    );
    if (local) {
      return local;
    }
    return failResult("codex", res.status === 401 ? "not_logged_in" : "error", res.error, {
      reason: res.status === 401 ? "missing_credentials" : "http_error",
    });
  }

  const { windows, planLabel, primaryRateLimits } = buildWindowsFromCodexWham(res.data);
  if (windows.length === 0) {
    return failResult("codex", "error", "用量响应无可用窗口", {
      reason: "parse_error",
      planLabel,
    });
  }

  void primaryRateLimits;
  return {
    provider: "codex",
    status: "ok",
    planLabel,
    windows,
    recordedAt: nowIso(),
  };
}

export async function fetchAntigravityQuota(
  _fetchImpl: QuotaFetchFn,
): Promise<ProviderQuotaResult> {
  const roots = [
    join(homedir(), ".gemini", "antigravity"),
    join(homedir(), ".gemini", "antigravity-ide"),
  ];
  const hasData = roots.some((r) => {
    try {
      return fs.existsSync(r);
    } catch {
      return false;
    }
  });
  if (!hasData) {
    return failResult("antigravity", "not_logged_in", "未找到 Antigravity 本机数据", {
      reason: "missing_credentials",
    });
  }
  return failResult(
    "antigravity",
    "unsupported",
    "Antigravity 暂无稳定公开配额接口，已保留展示位",
    { reason: "unsupported" },
  );
}

export async function fetchGrokQuota(
  _fetchImpl: QuotaFetchFn,
): Promise<ProviderQuotaResult> {
  const roots = [
    join(homedir(), ".grok"),
    join(homedir(), ".config", "Grok Bot"),
  ];
  const hasSession = roots.some((r) => {
    try {
      return fs.existsSync(join(r, "sessions")) || fs.existsSync(r);
    } catch {
      return false;
    }
  });
  if (!hasSession) {
    return failResult("grok", "not_logged_in", "未找到 Grok 本机会话数据", {
      reason: "missing_credentials",
    });
  }
  const credCandidates = [
    join(homedir(), ".grok", "credentials.json"),
    join(homedir(), ".grok", "auth.json"),
  ];
  if (!authFileExists(credCandidates)) {
    return failResult(
      "grok",
      "unsupported",
      "Grok 暂无公开配额接口，已保留展示位",
      { reason: "unsupported" },
    );
  }
  return failResult(
    "grok",
    "unsupported",
    "Grok 配额端点未接入，已保留展示位",
    { reason: "unsupported" },
  );
}

const FETCHERS: Record<
  PrimaryProviderId,
  (fetchImpl: QuotaFetchFn) => Promise<ProviderQuotaResult>
> = {
  cursor: fetchCursorQuota,
  claude: fetchClaudeQuota,
  codex: fetchCodexQuota,
  antigravity: fetchAntigravityQuota,
  grok: fetchGrokQuota,
};

export function resolveProvidersToFetch(
  config: QuotaFetchProvidersConfig,
  override?: PrimaryProviderId[],
): PrimaryProviderId[] {
  if (!config.enabled) {
    return [];
  }
  const base = override?.length ? override : QUOTA_PROVIDER_ORDER;
  return base.filter((p) => {
    switch (p) {
      case "cursor":
        return config.cursor;
      case "claude":
        return config.claude;
      case "codex":
        return config.codex;
      case "antigravity":
        return config.antigravity;
      case "grok":
        return config.grok;
      default:
        return false;
    }
  });
}

export async function refreshProviderQuotas(options: {
  config?: QuotaFetchProvidersConfig;
  providers?: PrimaryProviderId[];
  fetchImpl?: QuotaFetchFn;
}): Promise<ProviderQuotaResult[]> {
  const config = options.config ?? DEFAULT_QUOTA_FETCH_PROVIDERS;
  const fetchImpl = options.fetchImpl ?? createQuotaFetch();
  const list = resolveProvidersToFetch(config, options.providers);
  const tasks = list.map(async (provider) => {
    try {
      const fn = FETCHERS[provider];
      return await fn(fetchImpl);
    } catch {
      return failResult(provider, "error", "拉取失败", { reason: "network_error" });
    }
  });
  return Promise.all(tasks);
}

/** When live Codex fetch fails, keep indexed JSONL `rate_limits` if present. */
export function codexFallbackFromIndexedSnapshot(
  latest: QuotaSnapshot | undefined,
): ProviderQuotaResult | undefined {
  if (!latest) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(latest.rawJson);
  } catch {
    return undefined;
  }
  if (parsed != null && typeof parsed === "object") {
    const source = (parsed as { source?: string }).source;
    const windowsArr = (parsed as { windows?: unknown }).windows;
    const hasFetchWindows =
      source === "quota_fetch" &&
      Array.isArray(windowsArr) &&
      windowsArr.some(
        (w) =>
          w != null &&
          typeof w === "object" &&
          (w as { usedPct?: number }).usedPct !== undefined,
      );
    if (source === "quota_fetch" && !hasFetchWindows) {
      const rl = unwrapCodexRateLimits(parsed);
      if (!rl || !codexRateLimitsHasUsableWindow(rl)) {
        return undefined;
      }
      parsed = rl;
    } else if (source === "quota_fetch" && hasFetchWindows) {
      return {
        provider: "codex",
        status: "ok",
        message:
          (parsed as { message?: string }).message ??
          "来自上次额度拉取结果的快照",
        windows: windowsArr as QuotaWindowSnapshot[],
        recordedAt: latest.recordedAt,
        ...((parsed as { planLabel?: string }).planLabel
          ? { planLabel: (parsed as { planLabel?: string }).planLabel }
          : {}),
      };
    }
  }
  const limits = unwrapCodexRateLimits(parsed) ?? parsed;
  if (!codexRateLimitsHasUsableWindow(limits)) {
    const used = quotaUsedPctFromRateLimits(limits);
    const resetsAt = quotaResetsAtFromRateLimits(limits, latest.recordedAt);
    if (used === undefined && !resetsAt) {
      return undefined;
    }
  }
  const windows = windowsFromCodexRateLimits(limits, latest.recordedAt);
  if (windows.length === 0) {
    return undefined;
  }
  return {
    provider: "codex",
    status: "ok",
    message: "来自会话索引的 Codex 额度快照",
    windows,
    recordedAt: latest.recordedAt,
  };
}