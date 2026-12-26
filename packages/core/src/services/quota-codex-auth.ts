import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface CodexAuthSnapshot {
  accessToken: string;
  accountId?: string;
  source: string;
}

export function codexHome(): string {
  return process.env.CODEX_HOME?.trim() || join(homedir(), ".codex");
}

export function codexAuthPaths(): string[] {
  const home = codexHome();
  return [
    join(home, "auth.json"),
    join(home, "sessions", "auth.json"),
    join(homedir(), ".config", "codex", "auth.json"),
  ];
}

export function readCodexAuth(): CodexAuthSnapshot | undefined {
  for (const p of codexAuthPaths()) {
    try {
      if (!fs.existsSync(p)) {
        continue;
      }
      const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as Record<
        string,
        unknown
      >;
      const t =
        parsed.access_token ??
        parsed.accessToken ??
        (parsed.tokens as Record<string, unknown> | undefined)?.access_token;
      if (typeof t !== "string" || !t.trim()) {
        continue;
      }
      const account =
        parsed.account_id ??
        parsed.accountId ??
        parsed.chatgpt_account_id ??
        parsed.chatgptAccountId;
      const accountId = typeof account === "string" ? account.trim() : undefined;
      return {
        accessToken: t.trim(),
        ...(accountId ? { accountId } : {}),
        source: p,
      };
    } catch {
      /* next */
    }
  }
  return undefined;
}

const DEFAULT_CODEX_PROVIDERS = new Set([
  "openai",
  "chatgpt",
  "default",
  "",
]);

/** Non-default `model_provider` from ~/.codex/config.toml (e.g. custom API gateway). */
export function readCodexCustomModelProvider(): string | undefined {
  const candidates = [
    join(codexHome(), "config.toml"),
    join(homedir(), ".codex", "config.toml"),
  ];
  for (const p of candidates) {
    try {
      if (!fs.existsSync(p)) {
        continue;
      }
      const text = fs.readFileSync(p, "utf8");
      const match = /^\s*model_provider\s*=\s*["']?([^"'\n#]+)["']?\s*$/im.exec(
        text,
      );
      if (!match) {
        continue;
      }
      const name = match[1]!.trim().toLowerCase();
      if (DEFAULT_CODEX_PROVIDERS.has(name)) {
        return undefined;
      }
      return match[1]!.trim();
    } catch {
      /* next */
    }
  }
  return undefined;
}

export function codexUsesKeyringStorage(): boolean | undefined {
  const candidates = [
    join(codexHome(), "config.toml"),
    join(homedir(), ".codex", "config.toml"),
  ];
  for (const p of candidates) {
    try {
      if (!fs.existsSync(p)) {
        continue;
      }
      const text = fs.readFileSync(p, "utf8");
      if (/cli_auth_credentials_store\s*=\s*["']keyring["']/i.test(text)) {
        return true;
      }
      if (/cli_auth_credentials_store\s*=\s*["']file["']/i.test(text)) {
        return false;
      }
    } catch {
      /* next */
    }
  }
  return undefined;
}