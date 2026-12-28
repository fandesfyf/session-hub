import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  codexFallbackFromIndexedSnapshot,
  fetchClaudeQuota,
  fetchCodexQuota,
  providerQuotaResultToSnapshot,
  refreshProviderQuotas,
  type ProviderQuotaResult,
} from "./quota-fetcher.js";

const tempHomes: string[] = [];

function withTempHome(): string {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "shub-home-"));
  tempHomes.push(home);
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  vi.spyOn(os, "homedir").mockReturnValue(home);
  return home;
}

const claudeGatewayEnvKeys = [
  "ANTHROPIC_BASE_URL",
  "CLAUDE_API_BASE",
  "ANTHROPIC_API_KEY",
  "CLAUDE_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "CLAUDE_OAUTH_TOKEN",
  "CLAUDE_CONFIG_DIR",
] as const;

function isolateClaudeGatewayEnv(): void {
  for (const key of claudeGatewayEnvKeys) {
    vi.stubEnv(key, "");
  }
  delete process.env.ANTHROPIC_BASE_URL;
  delete process.env.CLAUDE_API_BASE;
}

afterEach(() => {
  for (const home of tempHomes.splice(0)) {
    fs.rmSync(home, { recursive: true, force: true });
  }
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function mockFetch(body: unknown, status = 200): typeof fetch {
  return vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  })) as typeof fetch;
}

const JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0In0.sig";

describe("quota-fetcher", () => {
  it("parses Claude oauth usage and strips secrets from raw_json", async () => {
    isolateClaudeGatewayEnv();
    const home = withTempHome();
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".claude", ".credentials.json"),
      JSON.stringify({ claudeAiOauth: { accessToken: JWT } }),
    );
    const fetchImpl = mockFetch({
      five_hour: { utilization: 0.42, resets_at: "2026-12-25T12:00:00.000Z" },
      seven_day: { utilization: 12, resets_at: "2026-12-31T00:00:00.000Z" },
    });
    const result = await fetchClaudeQuota(fetchImpl);
    expect(result.status).toBe("ok");
    expect(result.windows[0]?.usedPct).toBe(42);
    const snap = providerQuotaResultToSnapshot(result);
    expect(snap.rawJson).not.toMatch(/eyJ|accessToken|Bearer/i);
  });

  it("parses Codex wham/usage windows", async () => {
    const home = withTempHome();
    fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".codex", "auth.json"),
      JSON.stringify({ access_token: JWT }),
    );
    const fetchImpl = mockFetch({
      plan_type: "plus",
      rate_limit: {
        primary_window: {
          used_percent: 55,
          limit_window_seconds: 18_000,
          reset_at: "2026-12-25T15:00:00.000Z",
        },
      },
    });
    const result = await fetchCodexQuota(fetchImpl);
    expect(result.status).toBe("ok");
    expect(result.windows[0]?.usedPct).toBe(55);
    const snap = providerQuotaResultToSnapshot(result);
    expect(snap.rawJson).not.toMatch(/access_token|Bearer/i);
  });

  it("returns not_logged_in when Codex auth missing", async () => {
    withTempHome();
    const result = await fetchCodexQuota(mockFetch({}));
    expect(result.status).toBe("not_logged_in");
  });

  it("uses local rollout when auth.json missing", async () => {
    const home = withTempHome();
    const sessions = path.join(home, ".codex", "sessions", "2026", "12", "01");
    fs.mkdirSync(sessions, { recursive: true });
    fs.writeFileSync(
      path.join(sessions, "rollout-a.jsonl"),
      `${JSON.stringify({
        timestamp: "2026-12-01T10:00:00.000Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          rate_limits: {
            primary: { used_percent: 61 },
            secondary: { used_percent: 12 },
          },
        },
      })}\n`,
    );
    const result = await fetchCodexQuota(mockFetch({}));
    expect(result.status).toBe("ok");
    expect(result.windows.map((w) => w.id)).toEqual(["primary", "secondary"]);
  });

  it("codexFallbackFromIndexedSnapshot keeps primary+secondary", () => {
    const fallback = codexFallbackFromIndexedSnapshot({
      provider: "codex",
      recordedAt: "2026-12-01T10:00:00.000Z",
      rawJson: JSON.stringify({
        primary: { used_percent: 8 },
        secondary: { used_percent: 55 },
      }),
    });
    expect(fallback?.status).toBe("ok");
    expect(fallback?.windows).toHaveLength(2);
  });

  it("maps disabled and HTTP failures without leaking response secrets", async () => {
    const fetchImpl = mockFetch(
      { access_token: "secret-token", error: "nope" },
      500,
    );
    const home = withTempHome();
    fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".codex", "auth.json"),
      JSON.stringify({ access_token: JWT }),
    );
    const result = await fetchCodexQuota(fetchImpl);
    expect(result.status).toBe("error");
    const snap = providerQuotaResultToSnapshot(result);
    expect(snap.rawJson).not.toMatch(/secret-token/i);
  });

  it("refreshProviderQuotas catches network errors", async () => {
    isolateClaudeGatewayEnv();
    vi.stubEnv("HTTP_PROXY", "");
    vi.stubEnv("HTTPS_PROXY", "");
    vi.stubEnv("ALL_PROXY", "");
    vi.stubEnv("http_proxy", "");
    vi.stubEnv("https_proxy", "");
    vi.stubEnv("all_proxy", "");
    const home = withTempHome();
    const codexHome = path.join(home, ".codex");
    vi.stubEnv("CODEX_HOME", codexHome);
    fs.mkdirSync(codexHome, { recursive: true });
    fs.writeFileSync(
      path.join(codexHome, "auth.json"),
      JSON.stringify({ access_token: JWT }),
    );
    const fetchImpl = vi.fn(async () => {
      throw new Error("timeout");
    }) as typeof fetch;
    const results = await refreshProviderQuotas({
      config: {
        enabled: true,
        cursor: false,
        claude: false,
        codex: true,
        antigravity: false,
        grok: false,
      },
      fetchImpl,
    });
    const codex = results.find((r) => r.provider === "codex");
    expect(codex?.status).toBe("error");
  });

  it("never writes tokens into snapshot for synthetic error results", () => {
    const result: ProviderQuotaResult = {
      provider: "cursor",
      status: "error",
      message: "凭据已过期",
      windows: [],
      recordedAt: new Date().toISOString(),
    };
    const snap = providerQuotaResultToSnapshot(result);
    expect(snap.rawJson).not.toMatch(/token|jwt|bearer/i);
  });
});