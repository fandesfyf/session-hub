import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import type { PrimaryProviderId, QuotaSnapshot } from "../types.js";
import {
  lookupCursorMembershipSnapshot,
} from "../providers/cursor-composer.js";
import { loadClaudeCredentials } from "./quota-claude-credentials.js";
import {
  detectClaudeCustomAnthropicGateway,
  isAnthropicOAuthAccessToken,
} from "./quota-claude-gateway.js";
import { buildWindowsFromClaudeUsage } from "./quota-claude-usage.js";
import { fetchClaudeUsageViaCli } from "./quota-claude-cli.js";
import {
  cursorAuthHeaderOrCookie,
  resolveCursorAccessToken,
} from "./quota-cursor-auth.js";
import { parseCursorUsageSummary } from "./quota-cursor-usage-summary.js";
import {
  codexUsesKeyringStorage,
  readCodexAuth,
  readCodexCustomModelProvider,
} from "./quota-codex-auth.js";
import { fetchCodexRateLimitsViaAppServer } from "./quota-codex-app-server.js";
import {
  antigravityConnectRpc,
  buildWindowsFromAntigravityQuotaSummary,
  discoverAntigravityHub,
  fetchAntigravityQuotaViaAgy,
  planLabelFromAntigravityStatus,
} from "./quota-antigravity-hub.js";
import { loadGrokAuthEntry } from "./quota-grok-auth.js";
import {
  fetchGrokUsageViaCli,
  grpcWebStatusIndicatesError,
  parseGrokUsageCliJson,
  readGrokAuthUsesCursorOidc,
} from "./quota-grok-cli.js";
import {
  GROK_CREDITS_RPC_URL,
  parseGrokCreditsGrpcWebBody,
} from "./quota-grok-billing.js";
import { encodeGrpcWebEmptyRequest } from "./protobuf-lite.js";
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
  directQuotaFetch,
  hasProxyEnv,
  isLikelyProxyNetworkFailure,
  isNonEmptyBearerToken,
  quotaFetchInit,
  quotaFetchInitForDirectRetry,
  QUOTA_FETCH_TIMEOUT_MS,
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

async function readFetchResponse(
  res: Response,
): Promise<
  | { ok: true; data: unknown }
  | { ok: false; status?: number; error: string; retryAfterSec?: number }
> {
  const text = await res.text();
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!res.ok) {
    const retryHeader = res.headers.get("retry-after");
    const retryAfterSec = retryHeader ? Number(retryHeader) : undefined;
    return {
      ok: false,
      status: res.status,
      error:
        res.status === 401 || res.status === 403
          ? "凭据已过期或未授权"
          : res.status === 429
            ? "请求过于频繁（429）"
            : "接口暂不可用",
      ...(Number.isFinite(retryAfterSec) && retryAfterSec! > 0
        ? { retryAfterSec: Math.floor(retryAfterSec!) }
        : {}),
    };
  }
  return { ok: true, data };
}

async function fetchJson(
  fetchImpl: QuotaFetchFn,
  url: string,
  init: RequestInit,
): Promise<
  | { ok: true; data: unknown }
  | { ok: false; status?: number; error: string; retryAfterSec?: number }
> {
  try {
    const res = await fetchImpl(url, init);
    return await readFetchResponse(res);
  } catch (e) {
    if (hasProxyEnv() && isLikelyProxyNetworkFailure(e)) {
      try {
        const res = await directQuotaFetch(
          url,
          quotaFetchInitForDirectRetry(init),
        );
        return await readFetchResponse(res);
      } catch (directErr) {
        const msg =
          directErr instanceof Error ? directErr.message : String(directErr);
        if (/timeout|aborted/i.test(msg)) {
          return { ok: false, error: "请求超时" };
        }
        return { ok: false, error: "网络不可用" };
      }
    }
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

export function providerQuotaResultToSnapshot(result: ProviderQuotaResult): QuotaSnapshot {
  const primary = result.windows[0];
  const stale =
    result.status === "error" &&
    result.windows.length > 0 &&
    typeof result.message === "string" &&
    result.message.includes("保留");
  const payload: Record<string, unknown> = {
    status: result.status,
    source: "quota_fetch",
    ...(result.planLabel ? { planLabel: result.planLabel } : {}),
    ...(result.message ? { message: result.message } : {}),
    ...(result.reason ? { reason: result.reason } : {}),
    ...(stale ? { stale: true } : {}),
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
  const resolved = await resolveCursorAccessToken();

  if (!resolved && !planLabel) {
    return failResult("cursor", "not_logged_in", "未登录 Cursor", {
      reason: "missing_credentials",
    });
  }

  if (!resolved) {
    return {
      provider: "cursor",
      status: planLabel ? "error" : "not_logged_in",
      reason: "encrypted_credentials",
      planLabel,
      windows: [],
      message: planLabel
        ? "本机套餐可读，但 Cursor 令牌经 Electron safeStorage 加密，守护进程无法解密；可设置 CURSOR_SESSION_TOKEN（或 CURSOR_API_KEY）后重试"
        : "未登录 Cursor",
      recordedAt: nowIso(),
    };
  }

  const headers: Record<string, string> = {
    ...cursorAuthHeaderOrCookie(resolved.token),
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
  };

  const url = "https://cursor.com/api/usage-summary";
  const res = await fetchJson(fetchImpl, url, quotaFetchInit(headers));
  if (!res.ok) {
    return {
      provider: "cursor",
      status: res.status === 401 ? "not_logged_in" : "error",
      reason: res.status === 401 ? "missing_credentials" : "http_error",
      planLabel,
      windows: [],
      message: res.error,
      recordedAt: nowIso(),
    };
  }

  const parsed = parseCursorUsageSummary(res.data);
  if (parsed.windows.length === 0) {
    return failResult("cursor", "error", "用量响应无可用窗口", {
      reason: "parse_error",
      planLabel: parsed.planLabel ?? planLabel,
    });
  }
  return {
    provider: "cursor",
    status: "ok",
    planLabel: parsed.planLabel ?? planLabel,
    windows: parsed.windows,
    recordedAt: nowIso(),
  };
}

async function fetchClaudeUsageOnce(
  fetchImpl: QuotaFetchFn,
  token: string,
): Promise<
  | { ok: true; data: unknown }
  | { ok: false; status?: number; error: string; retryAfterSec?: number }
> {
  const res = await fetchJson(
    fetchImpl,
    "https://api.anthropic.com/api/oauth/usage",
    quotaFetchInit({
      Authorization: `Bearer ${token}`,
      "anthropic-beta": "oauth-2025-04-20",
    }),
  );
  if (!res.ok) {
    return res;
  }
  return { ok: true, data: res.data };
}

export async function fetchClaudeQuota(
  fetchImpl: QuotaFetchFn,
  options?: { bypassCache?: boolean },
): Promise<ProviderQuotaResult> {
  const customGateway = detectClaudeCustomAnthropicGateway();
  const creds = await loadClaudeCredentials();
  if (!creds) {
    if (customGateway) {
      return failResult(
        "claude",
        "unsupported",
        `通过自定义网关（${customGateway.displayHost}）接入，无 Anthropic 订阅额度`,
        { reason: "unsupported" },
      );
    }
    return failResult("claude", "not_logged_in", "未找到 Claude Code 登录凭据", {
      reason: "missing_credentials",
    });
  }
  const planFromCreds = creds.subscriptionType;

  if (
    !isAnthropicOAuthAccessToken(creds.accessToken) &&
    customGateway
  ) {
    return failResult(
      "claude",
      "unsupported",
      `通过自定义网关（${customGateway.displayHost}）接入，无 Anthropic 订阅额度`,
      { reason: "unsupported" },
    );
  }

  if (!isNonEmptyBearerToken(creds.accessToken)) {
    return failResult("claude", "not_logged_in", "Claude 凭据无效或已过期", {
      reason: "missing_credentials",
    });
  }

  let token = creds.accessToken;
  const attempt = async () => fetchClaudeUsageOnce(fetchImpl, token);

  let res = await attempt();
  if (
    !res.ok &&
    res.status === 401 &&
    !options?.bypassCache
  ) {
    const refreshed = await loadClaudeCredentials();
    if (refreshed?.accessToken) {
      token = refreshed.accessToken;
      res = await attempt();
    }
  }

  if (!res.ok && res.status === 429) {
    const retry = res.retryAfterSec ?? 60;
    return failResult(
      "claude",
      "error",
      `Anthropic 限流，约 ${retry} 秒后重试`,
      { reason: "http_error" },
    );
  }

  if (!res.ok) {
    const cliBody = await fetchClaudeUsageViaCli();
    if (cliBody) {
      const windows = buildWindowsFromClaudeUsage(cliBody);
      if (windows.length > 0) {
        return {
          provider: "claude",
          status: "ok",
          message: "远程 OAuth 失败，已回退 claude CLI get_usage",
          windows,
          recordedAt: nowIso(),
          ...(planFromCreds ? { planLabel: planFromCreds } : {}),
        };
      }
    }
    const fail = res as { ok: false; status?: number; error: string };
    return failResult(
      "claude",
      fail.status === 401 ? "not_logged_in" : "error",
      fail.error,
      { reason: fail.status === 401 ? "missing_credentials" : "http_error" },
    );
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
    ...(planFromCreds ? { planLabel: planFromCreds } : {}),
  };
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
  const auth = readCodexAuth();
  const token = auth?.accessToken;

  if (!token) {
    const rpc = await fetchCodexRateLimitsViaAppServer();
    if (rpc) {
      const built = providerResultFromCodexRateLimits({
        limits: rpc,
        recordedAt: nowIso(),
        message: "来自 codex app-server 的额度",
      });
      if (built.windows.length > 0) {
        return {
          provider: "codex",
          status: "ok",
          message: "来自 codex app-server 的额度",
          windows: built.windows,
          recordedAt: nowIso(),
        };
      }
    }
    const local = codexOkFromLocalRollout("来自本机 Codex rollout 的额度快照（无 auth.json）");
    if (local) {
      return local;
    }
    const customProvider = readCodexCustomModelProvider();
    if (customProvider) {
      return failResult(
        "codex",
        "unsupported",
        `当前使用自定义模型源（${customProvider}），无 ChatGPT 订阅额度`,
        { reason: "custom_provider" },
      );
    }
    const keyring = codexUsesKeyringStorage();
    const hint = keyring
      ? "Codex 凭据在系统钥匙串（keyring）中，未找到 auth.json；请安装 codex CLI 或检查登录状态"
      : "Codex CLI 未登录（无 auth.json），且未找到含 rate_limits 的 rollout";
    return failResult("codex", "not_logged_in", hint, {
      reason: "missing_credentials",
    });
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (auth?.accountId) {
    headers["ChatGPT-Account-Id"] = auth.accountId;
  }

  const res = await fetchJson(
    fetchImpl,
    "https://chatgpt.com/backend-api/wham/usage",
    quotaFetchInit(headers),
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
  fetchImpl: QuotaFetchFn,
  options?: { manualRefresh?: boolean },
): Promise<ProviderQuotaResult> {
  const roots = [
    join(homedir(), ".gemini", "antigravity"),
    join(homedir(), ".gemini", "antigravity-ide"),
    join(homedir(), ".gemini", "antigravity-cli"),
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

  const hub = discoverAntigravityHub();
  let hubWindows: QuotaWindowSnapshot[] = [];
  let planLabel: string | undefined;
  if (hub) {
    const summaryRes = await antigravityConnectRpc(
      fetchImpl,
      hub,
      "RetrieveUserQuotaSummary",
      {},
    );
    if (summaryRes.ok) {
      hubWindows = buildWindowsFromAntigravityQuotaSummary(summaryRes.data);
    }
    const statusRes = await antigravityConnectRpc(
      fetchImpl,
      hub,
      "GetUserStatus",
      {},
    );
    if (statusRes.ok) {
      planLabel = planLabelFromAntigravityStatus(statusRes.data);
    }
    if (hubWindows.length > 0) {
      return {
        provider: "antigravity",
        status: "ok",
        windows: hubWindows,
        recordedAt: nowIso(),
        ...(planLabel ? { planLabel } : {}),
      };
    }
  }

  void options?.manualRefresh;
  const agy = await fetchAntigravityQuotaViaAgy();
  if (agy) {
    const windows = buildWindowsFromAntigravityQuotaSummary(agy);
    if (windows.length > 0) {
      return {
        provider: "antigravity",
        status: "ok",
        message: "来自 agy usage --json",
        windows,
        recordedAt: nowIso(),
      };
    }
  }

  return failResult(
    "antigravity",
    hub ? "error" : "unsupported",
    hub
      ? "Antigravity 本机服务已发现，但配额响应为空"
      : "Antigravity 语言服务未运行；已尝试 agy usage --json 但仍无可用额度",
    { reason: hub ? "parse_error" : "unsupported" },
  );
}

async function grokResultFromCli(
  message: string,
): Promise<ProviderQuotaResult | undefined> {
  const body = await fetchGrokUsageViaCli();
  if (!body) {
    return undefined;
  }
  const parsed = parseGrokUsageCliJson(body);
  if (parsed.status !== "ok" || parsed.windows.length === 0) {
    return undefined;
  }
  return {
    provider: "grok",
    status: "ok",
    message,
    windows: parsed.windows,
    recordedAt: nowIso(),
    ...(parsed.planLabel ? { planLabel: parsed.planLabel } : {}),
  };
}

export async function fetchGrokQuota(
  fetchImpl: QuotaFetchFn,
): Promise<ProviderQuotaResult> {
  const entry = loadGrokAuthEntry();
  if (!entry) {
    const authPath = join(homedir(), ".grok", "auth.json");
    if (!authFileExists([authPath])) {
      const cliOnly = await grokResultFromCli("来自 grok usage --json");
      if (cliOnly) {
        return cliOnly;
      }
      return failResult("grok", "not_logged_in", "未找到 Grok CLI 凭据（~/.grok/auth.json）", {
        reason: "missing_credentials",
      });
    }
    const cliFallback = await grokResultFromCli("来自 grok usage --json");
    if (cliFallback) {
      return cliFallback;
    }
    return failResult("grok", "not_logged_in", "Grok 凭据已过期或无可用的 key", {
      reason: "missing_credentials",
    });
  }

  if (readGrokAuthUsesCursorOidc()) {
    const cliPrimary = await grokResultFromCli("来自 grok usage --json（Cursor OIDC）");
    if (cliPrimary) {
      return cliPrimary;
    }
  }

  try {
    const res = await fetchImpl(
      GROK_CREDITS_RPC_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/grpc-web+proto",
          "x-grpc-web": "1",
          Authorization: `Bearer ${entry.accessToken}`,
        },
        body: encodeGrpcWebEmptyRequest(),
        signal: AbortSignal.timeout(QUOTA_FETCH_TIMEOUT_MS),
      },
    );
    const grpcErr = grpcWebStatusIndicatesError(res.headers);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!res.ok) {
      const cli = await grokResultFromCli("gRPC 失败，已回退 grok usage --json");
      if (cli) {
        return cli;
      }
      return failResult(
        "grok",
        res.status === 401 ? "not_logged_in" : "error",
        res.status === 401 ? "凭据已过期或未授权" : "Grok 配额接口暂不可用",
        { reason: res.status === 401 ? "missing_credentials" : "http_error" },
      );
    }
    if (grpcErr.failed) {
      const cli = await grokResultFromCli(
        "gRPC 鉴权失败，已回退 grok usage --json",
      );
      if (cli) {
        return cli;
      }
      return failResult(
        "grok",
        res.status === 401 ? "not_logged_in" : "error",
        grpcErr.message ?? "Grok gRPC 鉴权失败",
        { reason: "http_error" },
      );
    }
    const windows = parseGrokCreditsGrpcWebBody(buf);
    if (windows.length === 0) {
      const cli = await grokResultFromCli("gRPC 响应为空，已回退 grok usage --json");
      if (cli) {
        return cli;
      }
      return failResult("grok", "error", "Grok 配额响应无法解析", {
        reason: "parse_error",
      });
    }
    return {
      provider: "grok",
      status: "ok",
      windows,
      recordedAt: nowIso(),
    };
  } catch {
    const cli = await grokResultFromCli("网络错误，已回退 grok usage --json");
    if (cli) {
      return cli;
    }
    return failResult("grok", "error", "请求 Grok 配额失败", {
      reason: "network_error",
    });
  }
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