import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCipheriv, pbkdf2Sync } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  decodeGrpcWebMessage,
  encodeGrpcWebEmptyRequest,
} from "./protobuf-lite.js";
import { buildWindowsFromAntigravityQuotaSummary } from "./quota-antigravity-hub.js";
import { buildWindowsFromClaudeUsage } from "./quota-claude-usage.js";
import { decryptCursorSafeStoragePayload } from "./quota-cursor-safe-storage.js";
import { buildCursorSessionCookie } from "./quota-cursor-auth.js";
import { parseCursorUsageSummary } from "./quota-cursor-usage-summary.js";
import {
  fetchClaudeQuota,
  fetchCursorQuota,
  fetchGrokQuota,
} from "./quota-fetcher.js";
import { parseGrokCreditsConfigProtobuf } from "./quota-grok-billing.js";
import { mergeQuotaResultWithPriorSnapshot } from "./quota-snapshot-preserve.js";
import { recordQuotaRefreshResults } from "./quota-usage-snapshots.js";
import { SessionHubDatabase } from "../db/index.js";

const tempHomes: string[] = [];

function withTempHome(): string {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "shub-quota-"));
  tempHomes.push(home);
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  vi.spyOn(os, "homedir").mockReturnValue(home);
  return home;
}

afterEach(() => {
  for (const home of tempHomes.splice(0)) {
    fs.rmSync(home, { recursive: true, force: true });
  }
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const JWT =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhdXRoMHx8dXNlcl8wMWFiY2RlZiJ9.x";

describe("quota ccassist parity", () => {
  it("builds Cursor session cookie from JWT sub", () => {
    const cookie = buildCursorSessionCookie(JWT);
    expect(cookie).toContain("WorkosCursorSessionToken=");
    expect(cookie).toContain("user_01abcdef");
    expect(cookie).toContain("%3A%3A");
  });

  it("parses cursor usage-summary plan percent", () => {
    const { windows, planLabel } = parseCursorUsageSummary({
      membershipType: "pro_plus",
      billingCycleEnd: "2026-12-31T00:00:00.000Z",
      individualUsage: {
        plan: { totalPercentUsed: 42.5, autoPercentUsed: 10, apiPercentUsed: 8 },
      },
    });
    expect(planLabel).toBe("pro_plus");
    expect(windows[0]?.id).toBe("plan_included");
    expect(windows[0]?.label).toMatch(/Included/);
    expect(windows[0]?.usedPct).toBe(42.5);
    expect(windows[0]?.resetsAt).toBe("2026-12-31T00:00:00.000Z");
  });

  it("parses cursor included + on-demand windows", () => {
    const { windows } = parseCursorUsageSummary({
      individualUsage: {
        plan: { totalPercentUsed: 15 },
        onDemand: { totalPercentUsed: 3 },
      },
    });
    expect(windows.map((w) => w.id)).toEqual(["plan_included", "on_demand"]);
    expect(windows[1]?.label).toMatch(/On-Demand/);
  });

  it("decrypts Linux v10 cursor-safe-storage with peanuts key", async () => {
    const key = pbkdf2Sync("peanuts", Buffer.from("saltysalt"), 1, 16, "sha1");
    const iv = Buffer.alloc(16, 0x20);
    const plaintext = "plain-cursor-jwt-token";
    const cipher = createCipheriv("aes-128-cbc", key, iv);
    const encrypted = Buffer.concat([
      Buffer.from("v10"),
      cipher.update(plaintext, "utf8"),
      cipher.final(),
    ]);
    const out = await decryptCursorSafeStoragePayload(encrypted.toString("base64"), {
      secretToolLookup: () => undefined,
      platform: "linux",
    });
    expect(out).toBe(plaintext);
  });

  it("accepts Claude sk-ant-oat OAuth tokens", async () => {
    const home = withTempHome();
    const token = "sk-ant-oat01-test-not-a-jwt";
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".claude", ".credentials.json"),
      JSON.stringify({ claudeAiOauth: { accessToken: token } }),
    );
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () =>
        JSON.stringify({
          five_hour: { utilization: 0.1, resets_at: "2026-12-25T00:00:00.000Z" },
        }),
    })) as typeof fetch;
    const result = await fetchClaudeQuota(fetchImpl);
    expect(result.status).toBe("ok");
    expect(result.windows[0]?.usedPct).toBe(10);
  });

  it("fetches Cursor quota via usage-summary with session cookie", async () => {
    withTempHome();
    vi.stubEnv("CURSOR_SESSION_TOKEN", JWT);
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () =>
        JSON.stringify({
          membershipType: "pro_plus",
          individualUsage: { plan: { totalPercentUsed: 12 } },
        }),
    })) as typeof fetch;
    const result = await fetchCursorQuota(fetchImpl);
    expect(result.status).toBe("ok");
    const init = (fetchImpl.mock.calls[0] as [string, RequestInit])[1];
    const headers = init.headers as Record<string, string>;
    expect(headers.Cookie).toMatch(/WorkosCursorSessionToken=/);
  });

  it("parses Antigravity quota summary buckets", () => {
    const windows = buildWindowsFromAntigravityQuotaSummary({
      groups: [
        {
          buckets: [
            { bucketId: "gemini-5h", remainingFraction: 0.25, resetTime: "2026-12-25T12:00:00.000Z" },
          ],
        },
      ],
    });
    expect(windows[0]?.usedPct).toBe(75);
    expect(windows[0]?.remainingPct).toBe(25);
  });

  it("parses Claude scoped limits", () => {
    const windows = buildWindowsFromClaudeUsage({
      five_hour: { utilization: 5 },
      limits: [{ kind: "weekly_scoped", model: "claude-sonnet", utilization: 20 }],
    });
    expect(windows.length).toBeGreaterThanOrEqual(2);
  });

  it("decodes grpc-web empty frame", () => {
    expect(encodeGrpcWebEmptyRequest().length).toBe(5);
    const body = new Uint8Array([0, 0, 0, 0, 2, 0x08, 0x2d]);
    const msg = decodeGrpcWebMessage(body);
    expect(msg?.length).toBe(2);
  });

  it("parses grok credits protobuf usage fraction", () => {
    const configInner = new Uint8Array([0x38, 0x19]);
    const message = new Uint8Array(2 + configInner.length);
    message[0] = 0x0a;
    message[1] = configInner.length;
    message.set(configInner, 2);
    const parsed = parseGrokCreditsConfigProtobuf(message);
    expect(parsed.usedPct).toBe(25);
  });

  it("mergeQuotaResultWithPriorSnapshot keeps windows on failure", () => {
    const merged = mergeQuotaResultWithPriorSnapshot(
      {
        provider: "cursor",
        status: "error",
        message: "网络不可用",
        windows: [],
        recordedAt: new Date().toISOString(),
        reason: "network_error",
      },
      {
        provider: "cursor",
        recordedAt: "2026-12-01T00:00:00.000Z",
        usedPct: 33,
        rawJson: JSON.stringify({
          status: "ok",
          windows: [{ id: "plan", label: "套餐", usedPct: 33 }],
        }),
      },
    );
    expect(merged.windows[0]?.usedPct).toBe(33);
    expect(merged.message).toMatch(/保留/);
  });

  it("recordQuotaRefreshResults preserves cursor snapshot on error", () => {
    const home = withTempHome();
    const dbPath = path.join(home, "q.db");
    const db = new SessionHubDatabase(dbPath);
    db.recordQuotaSnapshot({
      provider: "cursor",
      recordedAt: "2026-12-01T00:00:00.000Z",
      usedPct: 55,
      rawJson: JSON.stringify({
        status: "ok",
        windows: [{ id: "plan", label: "套餐", usedPct: 55 }],
      }),
    });
    recordQuotaRefreshResults(db, [
      {
        provider: "cursor",
        status: "error",
        message: "网络不可用",
        windows: [],
        recordedAt: new Date().toISOString(),
        reason: "network_error",
      },
    ]);
    const latest = db.getLatestQuota("cursor");
    expect(latest?.usedPct).toBe(55);
    expect(latest?.rawJson).toMatch(/保留/);
    db.close();
  });

  it("fetchGrokQuota parses grpc-web response", async () => {
    withTempHome();
    const token = "grok-test-key";
    fs.mkdirSync(path.join(os.homedir(), ".grok"), { recursive: true });
    fs.writeFileSync(
      path.join(os.homedir(), ".grok", "auth.json"),
      JSON.stringify({
        "https://auth.x.ai::cli": { key: token, expires_at: "2099-01-01T00:00:00Z" },
      }),
    );
    const framePayload = new Uint8Array([0x0a, 0x02, 0x38, 0x32]);
    const grpcBody = new Uint8Array(5 + framePayload.length);
    grpcBody[4] = framePayload.length;
    grpcBody.set(framePayload, 5);
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      arrayBuffer: async () => grpcBody.buffer,
    })) as typeof fetch;
    const result = await fetchGrokQuota(fetchImpl);
    expect(result.status).toBe("ok");
    expect(result.windows.length).toBeGreaterThan(0);
  });
});