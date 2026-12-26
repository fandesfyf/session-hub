import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

import type { QuotaFetchFn } from "./quota-fetch-http.js";
import { quotaFetchInit } from "./quota-fetch-http.js";
import type { QuotaWindowSnapshot } from "./quota-fetch-types.js";

export const ANTIGRAVITY_INSTALL_ROOTS = [
  "antigravity",
  "antigravity-ide",
  "antigravity-cli",
];

export interface AntigravityHubEndpoint {
  baseUrl: string;
  csrfToken: string;
  source: string;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readHubFile(root: string): AntigravityHubEndpoint | undefined {
  const daemonDir = join(root, "daemon");
  if (!fs.existsSync(daemonDir)) {
    return undefined;
  }
  let files: string[];
  try {
    files = fs.readdirSync(daemonDir).filter((f) => f.startsWith("hub_") && f.endsWith(".json"));
  } catch {
    return undefined;
  }
  for (const file of files) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(join(daemonDir, file), "utf8"),
      ) as {
        pid?: number;
        csrfToken?: string;
        httpPort?: number;
        httpsPort?: number;
      };
      const pid = parsed.pid;
      if (typeof pid === "number" && !isProcessAlive(pid)) {
        continue;
      }
      const token = parsed.csrfToken?.trim();
      const port = parsed.httpsPort ?? parsed.httpPort;
      if (!token || typeof port !== "number" || port <= 0) {
        continue;
      }
      const scheme = parsed.httpsPort ? "https" : "http";
      return {
        baseUrl: `${scheme}://127.0.0.1:${port}`,
        csrfToken: token,
        source: join(daemonDir, file),
      };
    } catch {
      /* try next */
    }
  }
  return undefined;
}

export function discoverAntigravityHub(): AntigravityHubEndpoint | undefined {
  const gemini = join(homedir(), ".gemini");
  for (const name of ANTIGRAVITY_INSTALL_ROOTS) {
    const root = join(gemini, name);
    const hub = readHubFile(root);
    if (hub) {
      return hub;
    }
  }
  const envToken = process.env.ANTIGRAVITY_SERVER_CSRF_TOKEN?.trim();
  if (envToken) {
    const port = Number(process.env.ANTIGRAVITY_SERVER_PORT ?? "42100");
    if (Number.isFinite(port) && port > 0) {
      return {
        baseUrl: `https://127.0.0.1:${port}`,
        csrfToken: envToken,
        source: "env:ANTIGRAVITY_SERVER_CSRF_TOKEN",
      };
    }
  }
  return undefined;
}

export async function antigravityConnectRpc(
  fetchImpl: QuotaFetchFn,
  hub: AntigravityHubEndpoint,
  method: string,
  _body: Record<string, unknown> = {},
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const url = `${hub.baseUrl}/exa.language_server_pb.LanguageServerService/${method}`;
  const prevTls = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  try {
    const res = await fetchImpl(
      url,
      {
        ...quotaFetchInit({
          "Content-Type": "application/json",
          "Connect-Protocol-Version": "1",
          "X-Codeium-Csrf-Token": hub.csrfToken,
        }),
        method: "POST",
        body: JSON.stringify({
          metadata: { ideName: "antigravity" },
          ..._body,
        }),
      },
    );
    const text = await res.text();
    let data: unknown = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    if (!res.ok) {
      return { ok: false, error: `本机 Antigravity 服务 HTTP ${res.status}` };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: "无法连接本机 Antigravity 语言服务" };
  } finally {
    if (prevTls === undefined) {
      delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    } else {
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = prevTls;
    }
  }
}

function pctFromRemainingFraction(fraction: number): number {
  const remaining = Math.min(1, Math.max(0, fraction));
  return Math.round((100 - remaining * 100) * 10) / 10;
}

function readRemainingFraction(bucket: Record<string, unknown>): number | undefined {
  const frac =
    bucket.remainingFraction ?? bucket.remaining_fraction;
  if (typeof frac === "number" && Number.isFinite(frac) && frac >= 0 && frac <= 1) {
    return frac;
  }
  const usedFrac = bucket.usedFraction ?? bucket.used_fraction;
  if (typeof usedFrac === "number" && Number.isFinite(usedFrac)) {
    const u = usedFrac <= 1 ? usedFrac : usedFrac / 100;
    return Math.min(1, Math.max(0, 1 - u));
  }
  return undefined;
}

function parseBucket(
  bucket: Record<string, unknown>,
  id: string,
  label: string,
): QuotaWindowSnapshot | undefined {
  if (bucket.disabled === true) {
    return undefined;
  }
  const frac = readRemainingFraction(bucket);
  if (frac === undefined) {
    return undefined;
  }
  const usedPct = pctFromRemainingFraction(frac);
  const reset =
    typeof bucket.resetTime === "string"
      ? bucket.resetTime
      : typeof bucket.reset_time === "string"
        ? bucket.reset_time
        : undefined;
  let resetsAt: string | undefined;
  if (reset) {
    const t = Date.parse(reset);
    resetsAt = Number.isFinite(t) ? new Date(t).toISOString() : undefined;
  }
  return {
    id,
    label,
    usedPct,
    remainingPct: Math.round(frac * 1000) / 10,
    ...(resetsAt ? { resetsAt } : {}),
  };
}

function bucketLabel(bucketId: string): { id: string; label: string } {
  const id = bucketId.trim();
  const lower = id.toLowerCase();
  if (lower.includes("5h") || lower.includes("5-h")) {
    return { id, label: lower.includes("gemini") ? "Gemini · 5 小时" : "Claude/GPT · 5 小时" };
  }
  if (lower.includes("week") || lower.includes("wk")) {
    return { id, label: lower.includes("gemini") ? "Gemini · 每周" : "Claude/GPT · 每周" };
  }
  return { id, label: id };
}

function extractAntigravityGroups(body: unknown): unknown[] {
  if (!body || typeof body !== "object") {
    return [];
  }
  const root = body as Record<string, unknown>;
  const candidates: unknown[] = [
    root.groups,
    (root.response as Record<string, unknown> | undefined)?.groups,
    (root.data as Record<string, unknown> | undefined)?.groups,
    (
      (root.command as Record<string, unknown> | undefined)?.data as
        | Record<string, unknown>
        | undefined
    )?.groups,
  ];
  for (const g of candidates) {
    if (Array.isArray(g)) {
      return g;
    }
  }
  return [];
}

function groupDisplayLabel(group: Record<string, unknown>): string | undefined {
  for (const key of [
    "label",
    "name",
    "groupName",
    "group_name",
    "windowLabel",
    "window_label",
    "window",
  ]) {
    const v = group[key];
    if (typeof v === "string" && v.trim()) {
      return v.trim();
    }
  }
  return undefined;
}

export function buildWindowsFromAntigravityQuotaSummary(
  body: unknown,
): QuotaWindowSnapshot[] {
  const groups = extractAntigravityGroups(body);
  if (groups.length === 0) {
    return [];
  }
  const windows: QuotaWindowSnapshot[] = [];
  for (const group of groups) {
    if (!group || typeof group !== "object") {
      continue;
    }
    const buckets = (group as { buckets?: unknown }).buckets;
    if (!Array.isArray(buckets)) {
      continue;
    }
    for (const bucket of buckets) {
      if (!bucket || typeof bucket !== "object") {
        continue;
      }
      const b = bucket as Record<string, unknown>;
      const gRec = group as Record<string, unknown>;
      const groupPrefix = groupDisplayLabel(gRec);
      const bucketId =
        typeof b.bucketId === "string"
          ? b.bucketId
          : typeof b.bucket_id === "string"
            ? b.bucket_id
            : typeof b.id === "string"
              ? b.id
              : `bucket-${windows.length}`;
      const { id, label: baseLabel } = bucketLabel(bucketId);
      const label = groupPrefix ? `${groupPrefix} · ${baseLabel}` : baseLabel;
      const w = parseBucket(b, id, label);
      if (w) {
        windows.push(w);
      }
    }
  }
  return windows;
}

export function planLabelFromAntigravityStatus(body: unknown): string | undefined {
  const root = body as Record<string, unknown>;
  const status = root.userStatus ?? root.user_status;
  if (!status || typeof status !== "object") {
    return undefined;
  }
  const s = status as Record<string, unknown>;
  const tier =
    s.subscriptionTier ??
    s.subscription_tier ??
    s.planType ??
    s.plan_type;
  if (typeof tier === "string" && tier.trim()) {
    return tier.trim();
  }
  const configs = root.clientModelConfigs ?? root.client_model_configs;
  if (Array.isArray(configs) && configs[0] && typeof configs[0] === "object") {
    const name = (configs[0] as { displayName?: string }).displayName;
    if (typeof name === "string" && name.trim()) {
      return name.trim();
    }
  }
  return undefined;
}

export async function fetchAntigravityQuotaViaAgy(): Promise<unknown | undefined> {
  const result = spawnSync("agy", ["usage", "--json"], {
    encoding: "utf8",
    timeout: 15_000,
  });
  if (result.status !== 0 || !result.stdout?.trim()) {
    return undefined;
  }
  try {
    return JSON.parse(result.stdout) as unknown;
  } catch {
    return undefined;
  }
}