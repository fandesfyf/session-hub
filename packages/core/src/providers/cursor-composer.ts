import fs from "node:fs";
import Database from "better-sqlite3";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import type { ProviderId, QuotaSnapshot } from "../types.js";

export interface CursorTokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface CursorMembershipSnapshot {
  membershipType: string;
  subscriptionStatus?: string | undefined;
}

/** Parse `composerData:<uuid>` JSON from Cursor `state.vscdb` (read-only). */
export function extractModelNameFromComposerDataJson(jsonText: string): string | undefined {
  try {
    const o = JSON.parse(jsonText) as {
      modelConfig?: {
        modelName?: string;
        selectedModels?: Array<{ modelId?: string }>;
      };
    };
    const name = o.modelConfig?.modelName?.trim();
    if (name) {
      return name;
    }
    const fromSelected = o.modelConfig?.selectedModels?.[0]?.modelId?.trim();
    return fromSelected || undefined;
  } catch {
    return undefined;
  }
}

export function defaultCursorStateVscdbPath(): string {
  return join(homedir(), ".config", "Cursor", "User", "globalStorage", "state.vscdb");
}

/** Best-effort read-only lookup; returns undefined when DB is missing or locked. */
export function parseTokenCountField(
  raw: unknown,
): { inputTokens: number; outputTokens: number } | undefined {
  if (raw == null) {
    return undefined;
  }
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw) as unknown;
    } catch {
      return undefined;
    }
  }
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const o = value as { inputTokens?: number; outputTokens?: number };
  const inputTokens = o.inputTokens ?? 0;
  const outputTokens = o.outputTokens ?? 0;
  if (inputTokens === 0 && outputTokens === 0) {
    return undefined;
  }
  return { inputTokens, outputTokens };
}

/** Token usage from `composerData:<id>` when bubble rows only carry zeros. */
/** Parse `composerData.createdAt` (ms number or ISO string) to ISO timestamp. */
export function extractCreatedAtFromComposerDataJson(
  jsonText: string,
): string | undefined {
  try {
    const o = JSON.parse(jsonText) as { createdAt?: number | string };
    const raw = o.createdAt;
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      return new Date(raw).toISOString();
    }
    if (typeof raw === "string" && raw.trim()) {
      const t = Date.parse(raw);
      if (Number.isFinite(t)) {
        return new Date(t).toISOString();
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function extractTokenUsageFromComposerDataJson(
  jsonText: string,
): CursorTokenUsage | undefined {
  try {
    const o = JSON.parse(jsonText) as {
      promptTokenBreakdown?: {
        totalUsedTokens?: number;
        categories?: Array<{ id?: string; estimatedTokens?: number }>;
      };
      contextTokensUsed?: number;
    };
    const breakdown = o.promptTokenBreakdown;
    if (typeof breakdown?.totalUsedTokens === "number" && breakdown.totalUsedTokens > 0) {
      let conversation = 0;
      for (const c of breakdown.categories ?? []) {
        if (c?.id === "conversation" && typeof c.estimatedTokens === "number") {
          conversation = c.estimatedTokens;
        }
      }
      const total = breakdown.totalUsedTokens;
      const inputTokens = Math.max(0, total - conversation);
      const outputTokens = conversation;
      if (inputTokens === 0 && outputTokens === 0) {
        return undefined;
      }
      return { inputTokens, outputTokens };
    }
    if (typeof o.contextTokensUsed === "number" && o.contextTokensUsed > 0) {
      return { inputTokens: o.contextTokensUsed, outputTokens: 0 };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function extractTokenUsageFromBubbleJson(
  jsonText: string,
): CursorTokenUsage | undefined {
  try {
    const o = JSON.parse(jsonText) as { tokenCount?: unknown };
    const tc = parseTokenCountField(o.tokenCount);
    return tc ? { inputTokens: tc.inputTokens, outputTokens: tc.outputTokens } : undefined;
  } catch {
    return undefined;
  }
}

const BUBBLE_SCAN_LIMIT = 5_000;

/** PRIMARY KEY range for `bubbleId:<uuid>:*` (avoids full-table `LIKE` scans). */
export function bubbleIdKeyRange(rawId: string): { lo: string; hi: string } {
  const lo = `bubbleId:${rawId}:`;
  const hi = `bubbleId:${rawId};`;
  return { lo, hi };
}

let roCursorDb: { path: string; db: Database.Database } | undefined;

function readonlyCursorDb(dbPath: string): Database.Database | undefined {
  if (!fs.existsSync(dbPath)) {
    return undefined;
  }
  try {
    if (roCursorDb?.path === dbPath) {
      return roCursorDb.db;
    }
    roCursorDb?.db.close();
    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    roCursorDb = { path: dbPath, db };
    return db;
  } catch {
    return undefined;
  }
}

const CHAT_STORE_CACHE_TTL_MS = 60_000;
let chatStoreIndexCache: { root: string; builtAt: number; map: Map<string, string> } | undefined;

export function defaultCursorChatsRoot(): string {
  return join(homedir(), ".cursor", "chats");
}

function getCursorChatStorePath(rawId: string, chatsRoot: string): string | undefined {
  const now = Date.now();
  if (
    !chatStoreIndexCache ||
    chatStoreIndexCache.root !== chatsRoot ||
    now - chatStoreIndexCache.builtAt > CHAT_STORE_CACHE_TTL_MS
  ) {
    const map = new Map<string, string>();
    try {
      for (const hashEntry of fs.readdirSync(chatsRoot, { withFileTypes: true })) {
        if (!hashEntry.isDirectory()) {
          continue;
        }
        const hashDir = join(chatsRoot, hashEntry.name);
        for (const sessEntry of fs.readdirSync(hashDir, { withFileTypes: true })) {
          if (!sessEntry.isDirectory()) {
            continue;
          }
          const storeDb = join(hashDir, sessEntry.name, "store.db");
          if (fs.existsSync(storeDb)) {
            map.set(sessEntry.name, storeDb);
          }
        }
      }
    } catch {
      // Missing or unreadable ~/.cursor/chats directory is fine.
    }
    chatStoreIndexCache = { root: chatsRoot, builtAt: now, map };
  }
  return chatStoreIndexCache.map.get(rawId);
}

/** Normalize system prompt `"powered by ..."` labels to model slugs. */
export function extractModelFromChatStoreSystemText(text: string): string | undefined {
  const m = text.match(/powered by ([A-Za-z0-9][A-Za-z0-9 ._/-]*?)\.(?:\s|\r|\n|$)/i);
  const raw = m?.[1]?.trim();
  if (!raw) {
    return undefined;
  }
  const slug = raw.toLowerCase().replace(/\s+/g, "-");
  if (slug === "opus-4.6") {
    return "claude-opus-4.6";
  }
  return slug;
}

/**
 * Fallback model lookup for headless Cursor CLI sessions that have no `composerData`
 * row in `state.vscdb`, reading only the first few blobs of `~/.cursor/chats/.../store.db`.
 */
export function lookupCursorChatStoreModel(
  rawId: string,
  chatsRoot: string = defaultCursorChatsRoot(),
): string | undefined {
  if (!rawId || !/^[0-9a-f-]{32,36}$/i.test(rawId)) {
    return undefined;
  }
  const storeDbPath = getCursorChatStorePath(rawId, chatsRoot);
  if (!storeDbPath) {
    return undefined;
  }
  let db: Database.Database | undefined;
  try {
    db = new Database(storeDbPath, { readonly: true, fileMustExist: true });
    db.pragma("busy_timeout = 100");
    const rows = db.prepare("SELECT data FROM blobs LIMIT 5").all() as Array<{
      data: Buffer | string;
    }>;
    for (const row of rows) {
      const text = rowToString(row.data);
      if (!text) {
        continue;
      }
      const model = extractModelFromChatStoreSystemText(text);
      if (model) {
        return model;
      }
    }
    return undefined;
  } catch {
    return undefined;
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close errors
    }
  }
}

/** Sum `tokenCount` across `bubbleId:<composerId>:*` rows (read-only). */
export function lookupCursorComposerTokenUsage(
  rawId: string,
  dbPath: string = defaultCursorStateVscdbPath(),
): CursorTokenUsage | undefined {
  if (!rawId) {
    return undefined;
  }
  const db = readonlyCursorDb(dbPath);
  if (!db) {
    return undefined;
  }
  try {
    const composerRow = db
      .prepare("SELECT value FROM cursorDiskKV WHERE key = ?")
      .get(`composerData:${rawId}`) as { value: Buffer | string } | undefined;
    if (composerRow?.value) {
      const composerText =
        typeof composerRow.value === "string"
          ? composerRow.value
          : composerRow.value.toString("utf8");
      const fromComposer = extractTokenUsageFromComposerDataJson(composerText);
      if (fromComposer) {
        return fromComposer;
      }
    }

    const { lo, hi } = bubbleIdKeyRange(rawId);
    const rows = db
      .prepare(
        `SELECT value FROM cursorDiskKV WHERE key >= ? AND key < ? LIMIT ?`,
      )
      .all(lo, hi, BUBBLE_SCAN_LIMIT) as { value: Buffer | string }[];

    let inputTokens = 0;
    let outputTokens = 0;
    for (const row of rows) {
      const text =
        typeof row.value === "string" ? row.value : row.value.toString("utf8");
      const part = extractTokenUsageFromBubbleJson(text);
      if (part) {
        inputTokens += part.inputTokens;
        outputTokens += part.outputTokens;
      }
    }
    if (inputTokens === 0 && outputTokens === 0) {
      return undefined;
    }
    return { inputTokens, outputTokens };
  } catch {
    return undefined;
  }
}

/** Non-secret plan metadata from Cursor `ItemTable` (no tokens / JWT). */
export function lookupCursorMembershipSnapshot(
  dbPath: string = defaultCursorStateVscdbPath(),
): CursorMembershipSnapshot | undefined {
  const db = readonlyCursorDb(dbPath);
  if (!db) {
    return undefined;
  }
  try {
    const typeRow = db
      .prepare("SELECT value FROM ItemTable WHERE key = ?")
      .get("cursorAuth/stripeMembershipType") as { value: Buffer | string } | undefined;
    const statusRow = db
      .prepare("SELECT value FROM ItemTable WHERE key = ?")
      .get("cursorAuth/stripeSubscriptionStatus") as { value: Buffer | string } | undefined;
    const membershipType = rowToString(typeRow?.value)?.trim();
    if (!membershipType) {
      return undefined;
    }
    const subscriptionStatus = rowToString(statusRow?.value)?.trim();
    return {
      membershipType,
      ...(subscriptionStatus ? { subscriptionStatus } : {}),
    };
  } catch {
    return undefined;
  }
}

export function buildCursorQuotaSnapshotFromMembership(
  membership: CursorMembershipSnapshot,
  recordedAt: string = new Date().toISOString(),
): QuotaSnapshot {
  return {
    provider: "cursor" as ProviderId,
    recordedAt,
    windowLabel: membership.membershipType,
    rawJson: JSON.stringify({
      membershipType: membership.membershipType,
      subscriptionStatus: membership.subscriptionStatus,
      source: "cursor.ItemTable",
      note: "剩余用量/账单额度不在本地库；需用户 opt-in 调用 Cursor 远程 usage API",
    }),
  };
}

function rowToString(value: Buffer | string | undefined): string | undefined {
  if (value == null) {
    return undefined;
  }
  return typeof value === "string" ? value : value.toString("utf8");
}

export function createdAtMsToIso(raw: unknown): string | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return new Date(raw).toISOString();
  }
  if (typeof raw === "string" && raw.trim()) {
    const t = Date.parse(raw);
    if (Number.isFinite(t)) {
      return new Date(t).toISOString();
    }
  }
  return undefined;
}

/** `~/.cursor/chats/<hash>/<id>/meta.json` or `store.db` meta when `composerData` is absent. */
export function lookupCursorChatStoreCreatedAt(
  rawId: string,
  chatsRoot: string = defaultCursorChatsRoot(),
): string | undefined {
  if (!rawId || !/^[0-9a-f-]{32,36}$/i.test(rawId)) {
    return undefined;
  }
  const storeDbPath = getCursorChatStorePath(rawId, chatsRoot);
  if (!storeDbPath) {
    return undefined;
  }
  const metaPath = join(dirname(storeDbPath), "meta.json");
  try {
    if (fs.existsSync(metaPath)) {
      const o = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
        createdAtMs?: number;
        createdAt?: number | string;
      };
      const fromMs = createdAtMsToIso(o.createdAtMs ?? o.createdAt);
      if (fromMs) {
        return fromMs;
      }
    }
  } catch {
    // fall through to store.db
  }
  let db: Database.Database | undefined;
  try {
    db = new Database(storeDbPath, { readonly: true, fileMustExist: true });
    db.pragma("busy_timeout = 100");
    const rows = db
      .prepare("SELECT key, value FROM meta WHERE key IN ('createdAt', 'createdAtMs')")
      .all() as Array<{ key: string; value: Buffer | string }>;
    for (const row of rows) {
      const text = rowToString(row.value);
      if (!text) {
        continue;
      }
      let parsed: unknown = text;
      if (/^\d+$/.test(text.trim())) {
        parsed = Number(text);
      } else {
        try {
          parsed = JSON.parse(text) as unknown;
        } catch {
          parsed = text;
        }
      }
      const iso = createdAtMsToIso(parsed);
      if (iso) {
        return iso;
      }
    }
    return undefined;
  } catch {
    return undefined;
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

export function lookupCursorComposerCreatedAt(
  rawId: string,
  dbPath: string = defaultCursorStateVscdbPath(),
): string | undefined {
  if (!rawId) {
    return undefined;
  }
  const db = readonlyCursorDb(dbPath);
  if (!db) {
    return undefined;
  }
  try {
    const row = db
      .prepare("SELECT value FROM cursorDiskKV WHERE key = ?")
      .get(`composerData:${rawId}`) as { value: Buffer | string } | undefined;
    if (!row?.value) {
      return undefined;
    }
    const text =
      typeof row.value === "string" ? row.value : row.value.toString("utf8");
    return extractCreatedAtFromComposerDataJson(text);
  } catch {
    return undefined;
  }
}

export function lookupCursorComposerModel(
  rawId: string,
  dbPath: string = defaultCursorStateVscdbPath(),
): string | undefined {
  if (!rawId) {
    return undefined;
  }
  const db = readonlyCursorDb(dbPath);
  if (!db) {
    return undefined;
  }
  try {
    const row = db
      .prepare("SELECT value FROM cursorDiskKV WHERE key = ?")
      .get(`composerData:${rawId}`) as { value: Buffer | string } | undefined;
    if (!row?.value) {
      return undefined;
    }
    const text =
      typeof row.value === "string" ? row.value : row.value.toString("utf8");
    return extractModelNameFromComposerDataJson(text);
  } catch {
    return undefined;
  }
}