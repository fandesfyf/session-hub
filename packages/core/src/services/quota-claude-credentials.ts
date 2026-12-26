import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface ClaudeCredentialSnapshot {
  accessToken: string;
  expiresAtMs?: number;
  subscriptionType?: string;
  source: string;
}

function readJson(path: string): unknown {
  return JSON.parse(fs.readFileSync(path, "utf8")) as unknown;
}

function tokenFromCredentialsJson(parsed: unknown): {
  token?: string;
  expiresAtMs?: number;
  subscriptionType?: string;
} {
  if (!parsed || typeof parsed !== "object") {
    return {};
  }
  const o = parsed as Record<string, unknown>;
  const oauth = (o.claudeAiOauth ?? o.oauth) as Record<string, unknown> | undefined;
  const t =
    oauth?.accessToken ??
    oauth?.access_token ??
    o.accessToken ??
    o.access_token;
  const token = typeof t === "string" ? t.trim() : undefined;
  const expires =
    oauth?.expiresAt ?? oauth?.expires_at;
  const expiresAtMs =
    typeof expires === "number" && Number.isFinite(expires) ? expires : undefined;
  const sub =
    oauth?.subscriptionType ?? oauth?.subscription_type;
  const subscriptionType =
    typeof sub === "string" ? sub.trim() : undefined;
  return { token, expiresAtMs, subscriptionType };
}

function credentialFileCandidates(): string[] {
  const configDir = process.env.CLAUDE_CONFIG_DIR?.trim();
  const out: string[] = [];
  if (configDir) {
    out.push(
      join(configDir, ".credentials.json"),
      join(configDir, "credentials.json"),
    );
  }
  const home = homedir();
  out.push(
    join(home, ".claude", ".credentials.json"),
    join(home, ".claude", "credentials.json"),
    join(home, ".config", "claude", ".credentials.json"),
    join(home, ".config", "claude", "credentials.json"),
  );
  return out;
}

function readMacosKeychainCredentials(): ClaudeCredentialSnapshot | undefined {
  if (process.platform !== "darwin") {
    return undefined;
  }
  try {
    const configDir = process.env.CLAUDE_CONFIG_DIR?.trim();
    const services = ["Claude Code-credentials"];
    if (configDir) {
      const hash = createHash("sha256")
        .update(configDir)
        .digest("hex")
        .slice(0, 8);
      services.push(`Claude Code-credentials-${hash}`);
    }
    for (const service of services) {
      try {
        const raw = execFileSync(
          "/usr/bin/security",
          ["find-generic-password", "-s", service, "-w"],
          { encoding: "utf8", timeout: 8000 },
        ).trim();
        if (!raw) {
          continue;
        }
        const { token, expiresAtMs, subscriptionType } = tokenFromCredentialsJson(
          JSON.parse(raw),
        );
        if (token) {
          return {
            accessToken: token,
            ...(expiresAtMs !== undefined ? { expiresAtMs } : {}),
            ...(subscriptionType ? { subscriptionType } : {}),
            source: "keychain",
          };
        }
      } catch {
        /* next service */
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function isNonEmptyBearerToken(token: string): boolean {
  return token.trim().length > 0;
}

export function loadClaudeCredentials(): ClaudeCredentialSnapshot | undefined {
  for (const key of ["CLAUDE_OAUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"]) {
    const env = process.env[key]?.trim();
    if (env && isNonEmptyBearerToken(env)) {
      return { accessToken: env, source: `env:${key}` };
    }
  }

  for (const path of credentialFileCandidates()) {
    try {
      if (!fs.existsSync(path) || !fs.statSync(path).isFile()) {
        continue;
      }
      const parsed = tokenFromCredentialsJson(readJson(path));
      if (parsed.token && isNonEmptyBearerToken(parsed.token)) {
        return {
          accessToken: parsed.token,
          ...(parsed.expiresAtMs !== undefined
            ? { expiresAtMs: parsed.expiresAtMs }
            : {}),
          ...(parsed.subscriptionType
            ? { subscriptionType: parsed.subscriptionType }
            : {}),
          source: path,
        };
      }
    } catch {
      /* try next */
    }
  }

  return readMacosKeychainCredentials();
}