import { Agent, ProxyAgent, fetch as undiciFetch } from "undici";

export const QUOTA_FETCH_TIMEOUT_MS = 8_000;

export type QuotaFetchFn = (
  url: string,
  init?: RequestInit,
) => Promise<Response>;

export function quotaFetchInit(
  headers?: Record<string, string>,
): RequestInit {
  return {
    headers: {
      Accept: "application/json",
      ...headers,
    },
    signal: AbortSignal.timeout(QUOTA_FETCH_TIMEOUT_MS),
  };
}

export function looksLikeJwt(value: string): boolean {
  const parts = value.split(".");
  return (
    parts.length === 3 &&
    parts[0]!.length > 0 &&
    parts[1]!.length > 0 &&
    !value.includes("cursor-safe-storage")
  );
}

/** Any non-empty bearer/cookie secret (Claude OAuth `sk-ant-oat01-...`, etc.). */
export function isNonEmptyBearerToken(value: string): boolean {
  return value.trim().length > 0;
}

export function isCursorEncryptedCredential(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.startsWith("cursor-safe-storage:") ||
    trimmed.startsWith("cursor-safe-storage/v") ||
    trimmed.startsWith("cursor-safe-")
  );
}

export function resolveProxyUrl(): string | undefined {
  const candidates = [
    process.env.HTTPS_PROXY,
    process.env.https_proxy,
    process.env.HTTP_PROXY,
    process.env.http_proxy,
    process.env.ALL_PROXY,
    process.env.all_proxy,
  ];
  for (const c of candidates) {
    const trimmed = c?.trim();
    if (trimmed) {
      return trimmed;
    }
  }
  return undefined;
}

let cachedQuotaFetch: QuotaFetchFn | undefined;

/** Node `fetch` ignores `HTTPS_PROXY`; use undici `ProxyAgent` when set. */
export function createQuotaFetch(): QuotaFetchFn {
  if (cachedQuotaFetch) {
    return cachedQuotaFetch;
  }
  const proxy = resolveProxyUrl();
  if (!proxy) {
    cachedQuotaFetch = globalThis.fetch.bind(globalThis);
    return cachedQuotaFetch;
  }
  const agent = new ProxyAgent(proxy);
  cachedQuotaFetch = async (url, init) => {
    const res = await undiciFetch(url, {
      ...(init ?? {}),
      dispatcher: agent,
    } as Parameters<typeof undiciFetch>[1]);
    return res as unknown as Response;
  };
  return cachedQuotaFetch;
}

export function resetQuotaFetchForTests(): void {
  cachedQuotaFetch = undefined;
}

export function hasProxyEnv(): boolean {
  return resolveProxyUrl() !== undefined;
}

const PROXY_NETWORK_ERROR_RE =
  /ECONNRESET|ECONNREFUSED|ETIMEDOUT|ECONNABORTED|fetch failed|socket hang up|network/i;

export function isLikelyProxyNetworkFailure(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  if (PROXY_NETWORK_ERROR_RE.test(msg)) {
    return true;
  }
  const cause = error instanceof Error ? error.cause : undefined;
  if (cause) {
    const causeMsg = cause instanceof Error ? cause.message : String(cause);
    return PROXY_NETWORK_ERROR_RE.test(causeMsg);
  }
  return false;
}

let cachedDirectAgent: Agent | undefined;

/** Single request bypassing HTTP(S)_PROXY (for localhost-sensitive Cursor API). */
export async function directQuotaFetch(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  if (!cachedDirectAgent) {
    cachedDirectAgent = new Agent();
  }
  const res = await undiciFetch(url, {
    ...(init ?? {}),
    dispatcher: cachedDirectAgent,
  } as Parameters<typeof undiciFetch>[1]);
  return res as unknown as Response;
}

export function resetDirectQuotaFetchForTests(): void {
  cachedDirectAgent = undefined;
}