import {
  CURSOR_LINUX_SECRET_ATTR_CANDIDATES,
  createDefaultLinuxSecretToolLookup,
  pythonSecretServiceLookupByLabels,
} from "./quota-cursor-linux-secret.js";
import { execFileStdout } from "./exec-file-async.js";
import { createDecipheriv, pbkdf2Sync } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const V10 = Buffer.from("v10");
const V11 = Buffer.from("v11");
const SALT = Buffer.from("saltysalt");
const CBC_IV = Buffer.alloc(16, 0x20);

/** Linux v10: PBKDF2-SHA1("peanuts", saltysalt, 1). */
export const LINUX_V10_KEY = pbkdf2Sha1("peanuts", 1);

export type SecretToolLookup = (
  attrs: Record<string, string>,
) => string | undefined | Promise<string | undefined>;

export type DpapiDecryptFn = (blob: Buffer) => Buffer | undefined;

export interface CursorSafeStorageDeps {
  secretToolLookup?: SecretToolLookup;
  dpapiDecrypt?: DpapiDecryptFn;
  readFile?: (p: string) => string;
  /** Test / cross-platform override (default `process.platform`). */
  platform?: NodeJS.Platform;
}

function pbkdf2Sha1(password: string, iterations: number): Buffer {
  return pbkdf2Sync(password, SALT, iterations, 16, "sha1");
}

function decryptAes128Cbc(
  key: Buffer,
  ciphertext: Buffer,
): Buffer | undefined {
  try {
    const decipher = createDecipheriv("aes-128-cbc", key, CBC_IV);
    decipher.setAutoPadding(true);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    return undefined;
  }
}

function plaintextUtf8(buf: Buffer | undefined): string | undefined {
  if (!buf) {
    return undefined;
  }
  return buf.toString("utf8").replace(/\0+$/g, "");
}

function stripVersionPrefix(encrypted: Buffer): { prefix: Buffer; body: Buffer } | undefined {
  if (encrypted.length < 4) {
    return undefined;
  }
  if (encrypted.subarray(0, 3).equals(V10)) {
    return { prefix: V10, body: encrypted.subarray(3) };
  }
  if (encrypted.subarray(0, 3).equals(V11)) {
    return { prefix: V11, body: encrypted.subarray(3) };
  }
  return undefined;
}

export function cursorLocalStatePath(dataRoot: string): string {
  return path.join(dataRoot, "Local State");
}

export function defaultCursorDataRoots(): string[] {
  const home = os.homedir();
  const platform = process.platform;
  if (platform === "darwin") {
    return [path.join(home, "Library", "Application Support", "Cursor")];
  }
  if (platform === "win32") {
    const appData = process.env.APPDATA?.trim();
    if (appData) {
      return [path.join(appData, "Cursor")];
    }
    return [path.join(home, "AppData", "Roaming", "Cursor")];
  }
  const xdg =
    process.env.XDG_CONFIG_HOME?.trim() || path.join(home, ".config");
  return [path.join(xdg, "Cursor")];
}

export function resolveCursorStateVscdbPath(): string | undefined {
  for (const root of defaultCursorDataRoots()) {
    const db = path.join(root, "User", "globalStorage", "state.vscdb");
    try {
      if (fs.existsSync(db) && fs.statSync(db).isFile()) {
        return db;
      }
    } catch {
      /* try next */
    }
  }
  return undefined;
}

async function defaultSecretToolLookup(
  attrs: Record<string, string>,
): Promise<string | undefined> {
  if (process.platform === "linux") {
    return createDefaultLinuxSecretToolLookup()(attrs);
  }
  const args = ["lookup"];
  for (const [k, v] of Object.entries(attrs)) {
    args.push(k, v);
  }
  return execFileStdout("secret-tool", args, 5000);
}

async function linuxV11Key(
  lookup: SecretToolLookup,
  useLabelFallback: boolean,
): Promise<Buffer | undefined> {
  const candidates =
    process.platform === "linux"
      ? CURSOR_LINUX_SECRET_ATTR_CANDIDATES
      : [
          { application: "cursor" },
          { application: "Cursor" },
          {
            service: "chrome_libsecret_os_crypt_password_v2",
            application: "cursor",
          },
          {
            service: "chrome_libsecret_os_crypt_password_v2",
            application: "Cursor",
          },
        ];
  let pass: string | undefined;
  for (const attrs of candidates) {
    pass = await lookup(attrs);
    if (pass) {
      break;
    }
  }
  if (!pass && useLabelFallback && process.platform === "linux") {
    pass = await pythonSecretServiceLookupByLabels(
      ["Chromium Safe Storage", "Cursor Safe Storage"],
      "Cursor",
    );
  }
  return pass ? pbkdf2Sha1(pass, 1) : undefined;
}

function readWindowsAesKey(
  dataRoot: string,
  readFile: (p: string) => string,
  dpapiDecrypt: DpapiDecryptFn,
): Buffer | undefined {
  const localState = cursorLocalStatePath(dataRoot);
  let raw: string;
  try {
    raw = readFile(localState);
  } catch {
    return undefined;
  }
  let json: { os_crypt?: { encrypted_key?: string } };
  try {
    json = JSON.parse(raw) as { os_crypt?: { encrypted_key?: string } };
  } catch {
    return undefined;
  }
  const b64 = json.os_crypt?.encrypted_key;
  if (!b64) {
    return undefined;
  }
  const enc = Buffer.from(b64, "base64");
  if (enc.length < 6 || enc.subarray(0, 5).toString() !== "DPAPI") {
    return undefined;
  }
  const unwrapped = dpapiDecrypt(enc.subarray(5));
  if (!unwrapped || unwrapped.length !== 32) {
    return undefined;
  }
  return unwrapped;
}

function decryptWindowsGcm(key: Buffer, encrypted: Buffer): Buffer | undefined {
  if (encrypted.length < 31 || !encrypted.subarray(0, 3).equals(V10)) {
    return undefined;
  }
  try {
    const nonce = encrypted.subarray(3, 15);
    const data = encrypted.subarray(15);
    const tag = data.subarray(data.length - 16);
    const ciphertext = data.subarray(0, data.length - 16);
    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    return undefined;
  }
}

async function macosKeychainPassword(): Promise<string | undefined> {
  if (process.platform !== "darwin") {
    return undefined;
  }
  for (const account of ["Cursor Key", "Cursor"]) {
    const trimmed = await execFileStdout(
      "/usr/bin/security",
      [
        "find-generic-password",
        "-s",
        "Cursor Safe Storage",
        "-a",
        account,
        "-w",
      ],
      8000,
    );
    if (trimmed) {
      return trimmed;
    }
  }
  return undefined;
}

export async function decryptCursorSafeStoragePayload(
  encryptedB64: string,
  deps: CursorSafeStorageDeps = {},
): Promise<string | undefined> {
  const readFile = deps.readFile ?? ((p: string) => fs.readFileSync(p, "utf8"));
  const lookup = deps.secretToolLookup ?? defaultSecretToolLookup;
  const useLabelFallback = deps.secretToolLookup === undefined;
  let encrypted: Buffer;
  try {
    encrypted = Buffer.from(encryptedB64.trim(), "base64");
  } catch {
    return undefined;
  }
  const parts = stripVersionPrefix(encrypted);
  if (!parts) {
    return undefined;
  }
  const { prefix, body } = parts;
  const platform = deps.platform ?? process.platform;

  if (platform === "linux") {
    if (prefix.equals(V11)) {
      const key =
        (await linuxV11Key(lookup, useLabelFallback)) ?? pbkdf2Sha1("", 1);
      const plain = plaintextUtf8(decryptAes128Cbc(key, body));
      if (plain) {
        return plain;
      }
    }
    return plaintextUtf8(decryptAes128Cbc(LINUX_V10_KEY, body));
  }

  if (platform === "darwin") {
    const password = await macosKeychainPassword();
    if (!password) {
      return undefined;
    }
    const key1003 = pbkdf2Sha1(password, 1003);
    let plain = decryptAes128Cbc(key1003, body);
    if (!plain && prefix.equals(V11)) {
      plain = decryptAes128Cbc(pbkdf2Sha1(password, 1), body);
    }
    return plaintextUtf8(plain);
  }

  if (platform === "win32") {
    const dpapi =
      deps.dpapiDecrypt ??
      (() => undefined as Buffer | undefined);
    for (const root of defaultCursorDataRoots()) {
      const aesKey = readWindowsAesKey(root, readFile, dpapi);
      if (!aesKey) {
        continue;
      }
      const plain = decryptWindowsGcm(aesKey, encrypted);
      const decoded = plaintextUtf8(plain);
      if (decoded) {
        return decoded;
      }
    }
  }

  return undefined;
}

/** Parse `cursor-safe-storage:v1:<base64>` wrapper from state.vscdb. */
export async function unwrapCursorSafeStorageToken(
  stored: string,
  deps?: CursorSafeStorageDeps,
): Promise<string | undefined> {
  const trimmed = stored.trim();
  const marker = "cursor-safe-storage:v1:";
  const idx = trimmed.indexOf(marker);
  const payload =
    idx >= 0 ? trimmed.slice(idx + marker.length) : trimmed.startsWith("cursor-safe-storage:")
      ? trimmed.split(":").slice(2).join(":")
      : trimmed;
  if (!payload) {
    return undefined;
  }
  return decryptCursorSafeStoragePayload(payload, deps);
}