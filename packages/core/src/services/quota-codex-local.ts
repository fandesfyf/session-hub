import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  codexRateLimitsHasUsableWindow,
  unwrapCodexRateLimits,
} from "./quota-codex-rate-limits.js";

export type CodexLocalRateLimitsHit = {
  limits: Record<string, unknown>;
  recordedAt: string;
};

export function resolveCodexHomeDir(): string {
  const env = process.env.CODEX_HOME?.trim();
  if (env) {
    return env;
  }
  return join(homedir(), ".codex");
}

function parseRateLimitsFromJsonlLine(line: string): CodexLocalRateLimitsHit | undefined {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes("rate_limits")) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed) as unknown;
  } catch {
    return undefined;
  }
  if (parsed == null || typeof parsed !== "object") {
    return undefined;
  }
  const root = parsed as Record<string, unknown>;
  const payload =
    root.payload != null && typeof root.payload === "object"
      ? (root.payload as Record<string, unknown>)
      : root;
  const limits = unwrapCodexRateLimits(payload);
  if (!limits || !codexRateLimitsHasUsableWindow(limits)) {
    return undefined;
  }
  const ts =
    typeof root.timestamp === "string"
      ? root.timestamp
      : typeof payload.timestamp === "string"
        ? payload.timestamp
        : undefined;
  const recordedAt =
    ts && Number.isFinite(Date.parse(ts))
      ? new Date(Date.parse(ts)).toISOString()
      : new Date().toISOString();
  return { limits, recordedAt };
}

function walkRolloutNewestFirst(
  sessionsDir: string,
  maxFiles: number,
  onFile: (filePath: string) => CodexLocalRateLimitsHit | undefined,
): CodexLocalRateLimitsHit | undefined {
  let files: string[] = [];
  try {
    files = collectRolloutFiles(sessionsDir);
  } catch {
    return undefined;
  }
  files.sort((a, b) => {
    try {
      return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs;
    } catch {
      return 0;
    }
  });
  for (const filePath of files.slice(0, maxFiles)) {
    const hit = onFile(filePath);
    if (hit) {
      return hit;
    }
  }
  return undefined;
}

function collectRolloutFiles(sessionsDir: string): string[] {
  const out: string[] = [];
  const stack: string[] = [sessionsDir];
  while (stack.length > 0) {
    const dir = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const full = join(dir, ent.name);
      if (ent.isDirectory()) {
        stack.push(full);
      } else if (ent.isFile() && ent.name.startsWith("rollout-") && ent.name.endsWith(".jsonl")) {
        out.push(full);
      }
    }
  }
  return out;
}

/** Scan Codex rollout JSONL for the newest `token_count.rate_limits` with usable windows. */
export function loadLatestCodexRolloutRateLimits(options?: {
  codexHome?: string;
  maxFiles?: number;
}): CodexLocalRateLimitsHit | undefined {
  const home = options?.codexHome ?? resolveCodexHomeDir();
  const sessionsDir = join(home, "sessions");
  if (!fs.existsSync(sessionsDir)) {
    return undefined;
  }
  const maxFiles = options?.maxFiles ?? 48;
  return walkRolloutNewestFirst(sessionsDir, maxFiles, (filePath) => {
    let content: string;
    try {
      content = fs.readFileSync(filePath, "utf8");
    } catch {
      return undefined;
    }
    const lines = content.split("\n");
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const hit = parseRateLimitsFromJsonlLine(lines[i] ?? "");
      if (hit) {
        return hit;
      }
    }
    return undefined;
  });
}