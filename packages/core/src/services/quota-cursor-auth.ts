import Database from "better-sqlite3";

import {
  decryptCursorSafeStoragePayload,
  resolveCursorStateVscdbPath,
  unwrapCursorSafeStorageToken,
  type CursorSafeStorageDeps,
} from "./quota-cursor-safe-storage.js";
import { isCursorEncryptedCredential } from "./quota-fetch-http.js";

function decodeJwtPayload(jwt: string): Record<string, unknown> | undefined {
  const parts = jwt.split(".");
  if (parts.length < 2) {
    return undefined;
  }
  try {
    const b64 = parts[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
    const json = Buffer.from(b64 + pad, "base64").toString("utf8");
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

export function workosUserIdFromAccessToken(accessToken: string): string | undefined {
  const claims = decodeJwtPayload(accessToken);
  const sub = claims?.sub;
  if (typeof sub !== "string" || !sub.trim()) {
    return undefined;
  }
  const userId = sub.split("|").pop()?.trim() ?? sub.trim();
  if (userId.startsWith("user_")) {
    return userId;
  }
  return undefined;
}

export function buildCursorSessionCookie(accessToken: string): string | undefined {
  const jwt = accessToken.trim();
  const uid = workosUserIdFromAccessToken(jwt);
  if (!uid) {
    return undefined;
  }
  return `WorkosCursorSessionToken=${encodeURIComponent(`${uid}::${jwt}`)}`;
}

export function normalizeCursorSessionEnv(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.includes("WorkosCursorSessionToken=")) {
    const eq = trimmed.indexOf("=");
    const val = decodeURIComponent(trimmed.slice(eq + 1).trim());
    return val || undefined;
  }
  if (trimmed.includes("%3A%3A")) {
    try {
      return decodeURIComponent(trimmed);
    } catch {
      return trimmed;
    }
  }
  if (trimmed.includes("::")) {
    return trimmed;
  }
  return trimmed;
}

export function readCursorItemString(
  key: string,
  dbPath?: string,
): string | undefined {
  const path = dbPath ?? resolveCursorStateVscdbPath();
  if (!path) {
    return undefined;
  }
  try {
    const db = new Database(path, { readonly: true, fileMustExist: true });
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

export async function resolveCursorAccessToken(
  deps?: CursorSafeStorageDeps,
): Promise<{ token: string; source: "vscdb" | "env" } | undefined> {
  const envRaw =
    process.env.CURSOR_SESSION_TOKEN?.trim() ||
    process.env.CURSOR_API_KEY?.trim();
  if (envRaw) {
    const normalized = normalizeCursorSessionEnv(envRaw);
    if (normalized) {
      if (normalized.includes("::")) {
        const jwt = normalized.split("::").slice(1).join("::");
        return { token: jwt.trim(), source: "env" };
      }
      return { token: normalized, source: "env" };
    }
  }

  const access = readCursorItemString("cursorAuth/accessToken");
  if (!access) {
    return undefined;
  }
  if (!isCursorEncryptedCredential(access)) {
    return { token: access, source: "vscdb" };
  }
  const decrypted =
    (await unwrapCursorSafeStorageToken(access, deps)) ??
    (access.includes(":")
      ? await decryptCursorSafeStoragePayload(
          access.split(":").pop() ?? "",
          deps,
        )
      : undefined);
  if (decrypted?.trim()) {
    return { token: decrypted.trim(), source: "vscdb" };
  }
  return undefined;
}

export function cursorAuthHeaderOrCookie(token: string): {
  Authorization?: string;
  Cookie?: string;
} {
  const cookie = buildCursorSessionCookie(token);
  if (cookie) {
    return { Cookie: cookie };
  }
  return { Authorization: `Bearer ${token}` };
}