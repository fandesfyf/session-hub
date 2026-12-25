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

export function isCursorEncryptedCredential(value: string): boolean {
  return (
    value.startsWith("cursor-safe-storage:") ||
    value.startsWith("cursor-safe-")
  );
}