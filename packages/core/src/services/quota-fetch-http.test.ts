import { afterEach, describe, expect, it } from "vitest";

import {
  isCursorEncryptedCredential,
  looksLikeJwt,
  resetQuotaFetchForTests,
} from "./quota-fetch-http.js";

afterEach(() => {
  resetQuotaFetchForTests();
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
});