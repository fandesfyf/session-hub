import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

import type { QuotaWindowSnapshot } from "./quota-fetch-types.js";

export function grokAuthPath(): string {
  const home = process.env.GROK_HOME?.trim() || join(homedir(), ".grok");
  return join(home, "auth.json");
}

export function grokAuthUsesCursorOidc(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") {
    return false;
  }
  const root = raw as Record<string, unknown>;
  if (root.auth_mode === "oidc") {
    const issuer = String(root.oidc_issuer ?? "");
    if (issuer.includes("cursor.com")) {
      return true;
    }
  }
  for (const key of Object.keys(root)) {
    if (key.includes("cursor") && key.includes("session")) {
      return true;
    }
  }
  return false;
}

export function readGrokAuthUsesCursorOidc(): boolean {
  try {
    const parsed = JSON.parse(fs.readFileSync(grokAuthPath(), "utf8")) as unknown;
    return grokAuthUsesCursorOidc(parsed);
  } catch {
    return false;
  }
}

export function parseGrokUsageCliJson(body: unknown): {
  windows: QuotaWindowSnapshot[];
  planLabel?: string;
  status: "ok" | "error";
  message?: string;
} {
  if (!body || typeof body !== "object") {
    return { windows: [], status: "error", message: "CLI 输出无效" };
  }
  const root = body as Record<string, unknown>;
  const status = root.status;
  if (status !== "ok") {
    return {
      windows: [],
      status: "error",
      message:
        typeof root.message === "string" ? root.message : "grok usage 返回非 ok",
    };
  }
  const used =
    typeof root.usedPercent === "number"
      ? root.usedPercent
      : typeof root.used_percent === "number"
        ? root.used_percent
        : undefined;
  const resetsAt =
    typeof root.resetsAt === "string"
      ? root.resetsAt
      : typeof root.resets_at === "string"
        ? root.resets_at
        : undefined;
  const plan =
    typeof root.plan === "string" && root.plan.trim()
      ? root.plan.trim()
      : undefined;
  const windows: QuotaWindowSnapshot[] = [];
  if (used !== undefined && Number.isFinite(used)) {
    const usedPct = Math.min(100, Math.max(0, Math.round(used * 10) / 10));
    const period =
      typeof root.period === "string" ? root.period : "monthly";
    windows.push({
      id: period === "monthly" ? "monthly" : "plan",
      label: period === "monthly" ? "月度周期" : "套餐周期",
      usedPct,
      remainingPct: Math.round((100 - usedPct) * 10) / 10,
      ...(resetsAt ? { resetsAt: normalizeIso(resetsAt) } : {}),
    });
  }
  return {
    windows,
    status: windows.length > 0 ? "ok" : "error",
    planLabel: plan,
    ...(windows.length === 0 ? { message: "grok usage 无额度字段" } : {}),
  };
}

function normalizeIso(raw: string): string | undefined {
  const t = Date.parse(raw);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

export function fetchGrokUsageViaCli(): unknown | undefined {
  const result = spawnSync("grok", ["usage", "--json"], {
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

/** gRPC-web status: 0 = OK; 16 = UNAUTHENTICATED; 7 = PERMISSION_DENIED */
export function grpcWebStatusIndicatesError(headers: Headers): {
  failed: boolean;
  message?: string;
} {
  const raw = headers.get("grpc-status") ?? headers.get("Grpc-Status");
  if (raw === null || raw === "") {
    return { failed: false };
  }
  const code = Number(raw);
  if (!Number.isFinite(code) || code === 0) {
    return { failed: false };
  }
  const msg =
    headers.get("grpc-message") ??
    headers.get("Grpc-Message") ??
    undefined;
  return {
    failed: true,
    message: msg ? decodeURIComponent(msg) : `grpc-status ${code}`,
  };
}