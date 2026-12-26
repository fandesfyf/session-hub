import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface ClaudeCustomGatewayHint {
  baseUrl: string;
  displayHost: string;
}

function hostFromBaseUrl(baseUrl: string): string {
  try {
    const u = new URL(baseUrl);
    return u.host || baseUrl;
  } catch {
    return baseUrl.replace(/^https?:\/\//i, "").split("/")[0] ?? baseUrl;
  }
}

function isDefaultAnthropicApi(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === "api.anthropic.com" || host.endsWith(".api.anthropic.com");
  } catch {
    return /api\.anthropic\.com/i.test(baseUrl);
  }
}

function readSettingsEnv(): Record<string, string> | undefined {
  const configDir = process.env.CLAUDE_CONFIG_DIR?.trim();
  const paths = [
    ...(configDir ? [join(configDir, "settings.json")] : []),
    join(homedir(), ".claude", "settings.json"),
    join(homedir(), ".config", "claude", "settings.json"),
  ];
  for (const p of paths) {
    try {
      if (!fs.existsSync(p) || !fs.statSync(p).isFile()) {
        continue;
      }
      const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as {
        env?: Record<string, unknown>;
      };
      const env = parsed.env;
      if (!env || typeof env !== "object") {
        continue;
      }
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(env)) {
        if (typeof v === "string" && v.trim()) {
          out[k] = v.trim();
        }
      }
      if (Object.keys(out).length > 0) {
        return out;
      }
    } catch {
      /* next */
    }
  }
  return undefined;
}

export function detectClaudeCustomAnthropicGateway(): ClaudeCustomGatewayHint | undefined {
  const fromEnv =
    process.env.ANTHROPIC_BASE_URL?.trim() ??
    process.env.CLAUDE_API_BASE?.trim();
  if (fromEnv && !isDefaultAnthropicApi(fromEnv)) {
    return { baseUrl: fromEnv, displayHost: hostFromBaseUrl(fromEnv) };
  }
  const settingsEnv = readSettingsEnv();
  const fromSettings = settingsEnv?.ANTHROPIC_BASE_URL?.trim();
  if (fromSettings && !isDefaultAnthropicApi(fromSettings)) {
    return {
      baseUrl: fromSettings,
      displayHost: hostFromBaseUrl(fromSettings),
    };
  }
  return undefined;
}

export function isAnthropicOAuthAccessToken(token: string): boolean {
  return token.trim().startsWith("sk-ant-oat");
}