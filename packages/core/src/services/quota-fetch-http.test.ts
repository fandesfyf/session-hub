import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isCursorEncryptedCredential,
  isLikelyProxyNetworkFailure,
  looksLikeJwt,
  quotaFetchInitForDirectRetry,
  QUOTA_FETCH_TIMEOUT_MS,
  quotaUndiciConnectOptions,
  resetDirectQuotaFetchForTests,
  resetQuotaFetchForTests,
} from "./quota-fetch-http.js";

afterEach(() => {
  resetQuotaFetchForTests();
  resetDirectQuotaFetchForTests();
});

describe("quota-fetch-http", () => {
  it("detects cursor safeStorage ciphertext prefixes", () => {
    expect(isCursorEncryptedCredential("cursor-safe-storage:v1:abc")).toBe(true);
    expect(isCursorEncryptedCredential("cursor-safe-legacy")).toBe(true);
    expect(
      isCursorEncryptedCredential(
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.a.b",
      ),
    ).toBe(false);
  });

  it("recognizes JWT shape without cursor-safe-storage marker", () => {
    expect(looksLikeJwt("eyJhbG.a.b")).toBe(true);
    expect(looksLikeJwt("cursor-safe-storage:v1:x.y.z")).toBe(false);
  });

  it("uses 15s quota fetch timeout and IPv4-only undici connect", () => {
    expect(QUOTA_FETCH_TIMEOUT_MS).toBe(15_000);
    expect(quotaUndiciConnectOptions()).toMatchObject({
      family: 4,
      autoSelectFamily: false,
      timeout: 15_000,
    });
  });

  it("treats TimeoutError and aborted messages as proxy retry candidates", () => {
    const timeoutErr = new Error("The operation was aborted");
    timeoutErr.name = "TimeoutError";
    expect(isLikelyProxyNetworkFailure(timeoutErr)).toBe(true);
    expect(isLikelyProxyNetworkFailure(new Error("请求超时 aborted"))).toBe(true);
  });

  it("quotaFetchInitForDirectRetry attaches a fresh non-aborted signal", () => {
    const stale = new AbortController();
    stale.abort();
    expect(stale.signal.aborted).toBe(true);
    const retry = quotaFetchInitForDirectRetry({
      signal: stale.signal,
      headers: { Cookie: "x" },
      method: "GET",
    });
    expect(retry.signal).not.toBe(stale.signal);
    expect(retry.signal?.aborted).toBe(false);
    expect(retry.headers).toEqual({ Cookie: "x" });
  });
});