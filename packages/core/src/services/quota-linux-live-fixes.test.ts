import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCipheriv, pbkdf2Sync } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  antigravityConnectRpc,
  buildWindowsFromAntigravityQuotaSummary,
} from "./quota-antigravity-hub.js";
import { detectClaudeCustomAnthropicGateway } from "./quota-claude-gateway.js";
import { readCodexCustomModelProvider } from "./quota-codex-auth.js";
import {
  CURSOR_LINUX_SECRET_ATTR_CANDIDATES,
  linuxSecretPasswordLookup,
  PYTHON_DBUS_LOOKUP_SCRIPT,
  PYTHON_LABEL_LOOKUP_SCRIPT,
  PYTHON_OPEN_PLAIN_SESSION_HELPER,
  secretToolLookup,
} from "./quota-cursor-linux-secret.js";
import { decryptCursorSafeStoragePayload } from "./quota-cursor-safe-storage.js";
import {
  hasProxyEnv,
  isLikelyProxyNetworkFailure,
  resetDirectQuotaFetchForTests,
  resetQuotaFetchForTests,
} from "./quota-fetch-http.js";
import {
  fetchAntigravityQuota,
  fetchClaudeQuota,
  fetchCodexQuota,
  fetchCursorQuota,
  fetchGrokQuota,
} from "./quota-fetcher.js";
import {
  grpcWebStatusIndicatesError,
  grokAuthUsesCursorOidc,
  parseGrokUsageCliJson,
} from "./quota-grok-cli.js";

const tempHomes: string[] = [];

function withTempHome(): string {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "shub-linux-quota-"));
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
  resetQuotaFetchForTests();
  resetDirectQuotaFetchForTests();
});

describe("Linux live quota fixes", () => {
  it("tries application=Cursor in Linux secret attribute candidates", () => {
    expect(
      CURSOR_LINUX_SECRET_ATTR_CANDIDATES.some(
        (a) => a.application === "Cursor",
      ),
    ).toBe(true);
  });

  it("linuxSecretPasswordLookup uses secret-tool then python without logging secrets", async () => {
    const execCalls: string[][] = [];
    const execFile = vi.fn(async (cmd: string, args: string[]) => {
      execCalls.push([cmd, ...args]);
      if (cmd === "secret-tool") {
        throw new Error("missing");
      }
      if (cmd === "python3") {
        return { stdout: "keyring-pass-from-python\n", stderr: "" };
      }
      throw new Error("unexpected");
    }) as unknown as import("./exec-file-async.js").ExecFileAsync;

    const pass = await linuxSecretPasswordLookup(
      { application: "Cursor" },
      { execFile, platform: "linux" },
    );
    expect(pass).toBe("keyring-pass-from-python");
    expect(execCalls.some((c) => c[0] === "secret-tool")).toBe(true);
    expect(execCalls.some((c) => c[0] === "python3")).toBe(true);
    const serialized = JSON.stringify(execCalls);
    expect(serialized).not.toContain("keyring-pass-from-python");
  });

  it("decrypts Linux v11 with application=Cursor key via injected lookup", async () => {
    const password = "real-cursor-keyring-secret";
    const key = pbkdf2Sync(password, Buffer.from("saltysalt"), 1, 16, "sha1");
    const iv = Buffer.alloc(16, 0x20);
    const plaintext = "jwt-from-v11-decrypt";
    const cipher = createCipheriv("aes-128-cbc", key, iv);
    const encrypted = Buffer.concat([
      Buffer.from("v11"),
      cipher.update(plaintext, "utf8"),
      cipher.final(),
    ]);
    const out = await decryptCursorSafeStoragePayload(encrypted.toString("base64"), {
      secretToolLookup: (attrs) =>
        attrs.application === "Cursor" ? password : undefined,
      platform: "linux",
    });
    expect(out).toBe(plaintext);
  });

  it("detects proxy network errors and hasProxyEnv", () => {
    vi.stubEnv("HTTPS_PROXY", "http://127.0.0.1:7897");
    expect(hasProxyEnv()).toBe(true);
    expect(isLikelyProxyNetworkFailure(new Error("fetch failed"))).toBe(true);
    expect(isLikelyProxyNetworkFailure(new Error("ECONNRESET"))).toBe(true);
    const t = new Error("timed out");
    t.name = "TimeoutError";
    expect(isLikelyProxyNetworkFailure(t)).toBe(true);
  });

  it("fetchCursorQuota retries cursor.com without proxy after proxy failure", async () => {
    vi.stubEnv("CURSOR_SESSION_TOKEN", "eyJhbG.a.b");
    vi.stubEnv("HTTPS_PROXY", "http://127.0.0.1:7897");
    const fetchImpl = vi.fn(async () => {
      throw new Error("ECONNRESET");
    }) as typeof fetch;

    const directSpy = vi
      .spyOn(await import("./quota-fetch-http.js"), "directQuotaFetch")
      .mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        text: async () =>
          JSON.stringify({
            membershipType: "pro",
            individualUsage: { plan: { totalPercentUsed: 8 } },
          }),
      } as Response);

    const result = await fetchCursorQuota(fetchImpl);
    expect(result.status).toBe("ok");
    expect(directSpy).toHaveBeenCalled();
    const retryInit = (directSpy.mock.calls[0] as [string, RequestInit])[1];
    expect(retryInit.signal?.aborted).toBe(false);
    directSpy.mockRestore();
  });

  it("fetchCursorQuota direct-retries on proxy timeout with fresh signal", async () => {
    vi.stubEnv("CURSOR_SESSION_TOKEN", "eyJhbG.a.b");
    vi.stubEnv("HTTPS_PROXY", "http://127.0.0.1:7897");
    const stale = new AbortController();
    stale.abort();
    const staleSignal = stale.signal;
    const fetchImpl = vi.fn(async () => {
      const err = new Error("The operation was aborted");
      err.name = "TimeoutError";
      throw err;
    }) as typeof fetch;

    const directSpy = vi
      .spyOn(await import("./quota-fetch-http.js"), "directQuotaFetch")
      .mockImplementation(async (_url, init) => {
        expect(init?.signal).not.toBe(staleSignal);
        expect(init?.signal?.aborted).toBe(false);
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          text: async () =>
            JSON.stringify({
              membershipType: "pro",
              individualUsage: { plan: { totalPercentUsed: 3 } },
            }),
        } as Response;
      });

    void staleSignal;
    const result = await fetchCursorQuota(fetchImpl);
    expect(result.status).toBe("ok");
    expect(directSpy).toHaveBeenCalled();
    directSpy.mockRestore();
  });

  it("parses grok usage --json CLI output", () => {
    const parsed = parseGrokUsageCliJson({
      status: "ok",
      plan: "Pro+",
      period: "monthly",
      usedPercent: 14.401935483870968,
      resetsAt: "2027-01-21T02:39:04Z",
      payAsYouGo: { mode: "disabled" },
    });
    expect(parsed.status).toBe("ok");
    expect(parsed.planLabel).toBe("Pro+");
    expect(parsed.windows[0]?.usedPct).toBe(14.4);
    expect(parsed.windows[0]?.resetsAt).toBe("2027-01-21T02:39:04.000Z");
  });

  it("detects cursor OIDC grok auth", () => {
    expect(
      grokAuthUsesCursorOidc({
        auth_mode: "oidc",
        oidc_issuer: "https://cursor.com",
        "cursor::session": { key: "x" },
      }),
    ).toBe(true);
  });

  it("grpcWebStatusIndicatesError handles grpc-status 16", () => {
    const h = new Headers({ "grpc-status": "16", "grpc-message": "Invalid bearer" });
    expect(grpcWebStatusIndicatesError(h).failed).toBe(true);
    expect(grpcWebStatusIndicatesError(new Headers({ "grpc-status": "0" })).failed).toBe(
      false,
    );
  });

  it("fetchGrokQuota falls back to grok usage on grpc-status 16", async () => {
    const home = withTempHome();
    fs.mkdirSync(path.join(home, ".grok"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".grok", "auth.json"),
      JSON.stringify({
        auth_mode: "oidc",
        oidc_issuer: "https://cursor.com",
        "cursor::session": { key: "cursor-token", expires_at: "2099-01-01T00:00:00Z" },
      }),
    );
    vi.spyOn(
      await import("./quota-grok-cli.js"),
      "fetchGrokUsageViaCli",
    ).mockResolvedValue({
      status: "ok",
      plan: "Pro+",
      period: "monthly",
      usedPercent: 20,
      resetsAt: "2027-01-01T00:00:00Z",
    });

    const fetchImpl = vi.fn() as typeof fetch;
    const result = await fetchGrokQuota(fetchImpl);
    expect(result.status).toBe("ok");
    expect(result.planLabel).toBe("Pro+");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fetchGrokQuota falls back to CLI when gRPC returns grpc-status 16", async () => {
    withTempHome();
    fs.mkdirSync(path.join(os.homedir(), ".grok"), { recursive: true });
    fs.writeFileSync(
      path.join(os.homedir(), ".grok", "auth.json"),
      JSON.stringify({
        "https://auth.x.ai::cli": { key: "xai-key", expires_at: "2099-01-01T00:00:00Z" },
      }),
    );
    const usageSpy = vi
      .spyOn(await import("./quota-grok-cli.js"), "fetchGrokUsageViaCli")
      .mockResolvedValue({
        status: "ok",
        plan: "Pro",
        usedPercent: 5,
        period: "monthly",
      });

    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ "grpc-status": "16" }),
      arrayBuffer: async () => new ArrayBuffer(0),
    })) as typeof fetch;

    const result = await fetchGrokQuota(fetchImpl);
    expect(result.status).toBe("ok");
    expect(usageSpy).toHaveBeenCalled();
    usageSpy.mockRestore();
  });

  it("parses agy usage command.data.groups snake_case buckets", () => {
    const windows = buildWindowsFromAntigravityQuotaSummary({
      command: {
        data: {
          groups: [
            {
              group_name: "Gemini",
              buckets: [
                {
                  id: "gemini-5h",
                  remaining_fraction: 0.82,
                  reset_time: "2026-12-25T12:00:00.000Z",
                },
              ],
            },
          ],
        },
      },
    });
    expect(windows[0]?.usedPct).toBe(18);
    expect(windows[0]?.remainingPct).toBe(82);
  });

  it("antigravityConnectRpc sends POST with metadata body", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      text: async () => "{}",
    })) as typeof import("./quota-fetch-http.js").QuotaFetchFn;
    await antigravityConnectRpc(
      fetchImpl,
      { baseUrl: "https://127.0.0.1:42100", csrfToken: "csrf", source: "test" },
      "RetrieveUserQuotaSummary",
    );
    const init = (fetchImpl.mock.calls[0] as [string, RequestInit])[1];
    expect(init.method).toBe("POST");
    expect(init.body).toContain("ideName");
    expect(init.body).toContain("antigravity");
  });

  it("fetchAntigravityQuota uses agy without manualRefresh when hub missing", async () => {
    const home = withTempHome();
    fs.mkdirSync(path.join(home, ".gemini", "antigravity"), { recursive: true });
    vi.spyOn(
      await import("./quota-antigravity-hub.js"),
      "fetchAntigravityQuotaViaAgy",
    ).mockResolvedValue({
      command: {
        data: {
          groups: [{ buckets: [{ id: "x", remaining_fraction: 0.5 }] }],
        },
      },
    });

    const result = await fetchAntigravityQuota(vi.fn() as typeof fetch);
    expect(result.status).toBe("ok");
    expect(result.message).toMatch(/agy/);
  });

  it("readCodexCustomModelProvider detects leju from config.toml", () => {
    const home = withTempHome();
    fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".codex", "config.toml"),
      'model_provider = "leju"\n',
    );
    expect(readCodexCustomModelProvider()).toBe("leju");
  });

  it("fetchCodexQuota returns custom provider message", async () => {
    const home = withTempHome();
    fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".codex", "config.toml"),
      'model_provider = "leju"\n',
    );
    const result = await fetchCodexQuota(vi.fn() as typeof fetch);
    expect(result.reason).toBe("custom_provider");
    expect(result.message).toMatch(/leju/);
  });

  it("detectClaudeCustomAnthropicGateway reads settings.json base URL", () => {
    const home = withTempHome();
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".claude", "settings.json"),
      JSON.stringify({
        env: { ANTHROPIC_BASE_URL: "http://127.0.0.1:19999" },
      }),
    );
    const gw = detectClaudeCustomAnthropicGateway();
    expect(gw?.displayHost).toBe("127.0.0.1:19999");
  });

  it("fetchClaudeQuota reports custom gateway when no OAuth credentials", async () => {
    const home = withTempHome();
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".claude", "settings.json"),
      JSON.stringify({
        env: {
          ANTHROPIC_BASE_URL: "http://127.0.0.1:19999",
          ANTHROPIC_AUTH_TOKEN: "custom-token",
        },
      }),
    );
    const result = await fetchClaudeQuota(vi.fn() as typeof fetch);
    expect(result.status).toBe("unsupported");
    expect(result.message).toMatch(/127\.0\.0\.1:19999/);
  });

  it("Python dbus scripts use plain b'' OpenSession, not dbus.ByteArray", () => {
    for (const src of [
      PYTHON_OPEN_PLAIN_SESSION_HELPER,
      PYTHON_DBUS_LOOKUP_SCRIPT,
      PYTHON_LABEL_LOOKUP_SCRIPT,
    ]) {
      expect(src).not.toContain("ByteArray");
      expect(src).toMatch(/OpenSession\("plain", b""\)/);
      expect(src).toContain('OpenSession("plain", dbus.String(""))');
    }
    expect(PYTHON_DBUS_LOOKUP_SCRIPT).not.toContain("secret_schema_get_generic");
    expect(PYTHON_DBUS_LOOKUP_SCRIPT).not.toContain("via_ctypes");
  });

  it("secretToolLookup never throws when secret-tool is absent", async () => {
    const execFile = vi.fn(async () => {
      throw new Error("ENOENT");
    }) as unknown as import("./exec-file-async.js").ExecFileAsync;
    await expect(
      secretToolLookup({ application: "Cursor" }, execFile),
    ).resolves.toBeUndefined();
  });
});