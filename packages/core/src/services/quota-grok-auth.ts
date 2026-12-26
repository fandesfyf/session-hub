import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface GrokAuthEntry {
  accessToken: string;
  email?: string;
  expiresAtSec?: number;
  issuerKey: string;
}

function parseExpires(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 10_000_000_000 ? Math.floor(value / 1000) : value;
  }
  if (typeof value === "string" && value.trim()) {
    const t = Date.parse(value);
    if (Number.isFinite(t)) {
      return Math.floor(t / 1000);
    }
    const n = Number(value);
    if (Number.isFinite(n)) {
      return n > 10_000_000_000 ? Math.floor(n / 1000) : n;
    }
  }
  return undefined;
}

function grokAuthPath(): string {
  const home =
    process.env.GROK_HOME?.trim() || join(homedir(), ".grok");
  return join(home, "auth.json");
}

export function loadGrokAuthEntry(nowSec = Math.floor(Date.now() / 1000)): GrokAuthEntry | undefined {
  const path = grokAuthPath();
  let parsed: Record<string, { key?: string; expires_at?: unknown; email?: string }>;
  try {
    parsed = JSON.parse(fs.readFileSync(path, "utf8")) as Record<
      string,
      { key?: string; expires_at?: unknown; email?: string }
    >;
  } catch {
    return undefined;
  }

  const entries: GrokAuthEntry[] = [];
  for (const [issuerKey, entry] of Object.entries(parsed)) {
    const token = entry?.key?.trim();
    if (!token) {
      continue;
    }
    entries.push({
      accessToken: token,
      issuerKey,
      ...(typeof entry.email === "string" ? { email: entry.email } : {}),
      ...(parseExpires(entry.expires_at) !== undefined
        ? { expiresAtSec: parseExpires(entry.expires_at) }
        : {}),
    });
  }
  if (entries.length === 0) {
    return undefined;
  }

  const score = (e: GrokAuthEntry): number => {
    let s = 0;
    if (e.issuerKey.includes("https://auth.x.ai")) {
      s += 100;
    }
    if (e.issuerKey.includes("https://accounts.x.ai")) {
      s += 80;
    }
    if (e.expiresAtSec !== undefined && e.expiresAtSec <= nowSec) {
      s -= 1000;
    }
    return s;
  };

  entries.sort((a, b) => score(b) - score(a));
  const chosen =
    entries.find(
      (e) => e.expiresAtSec === undefined || e.expiresAtSec > nowSec,
    ) ?? entries[0]!;
  if (chosen.expiresAtSec !== undefined && chosen.expiresAtSec <= nowSec) {
    return undefined;
  }
  return chosen;
}