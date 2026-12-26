import type { QuotaWindowSnapshot } from "./quota-fetch-types.js";

function pickNumber(obj: unknown, keys: string[]): number | undefined {
  if (!obj || typeof obj !== "object") {
    return undefined;
  }
  const o = obj as Record<string, unknown>;
  for (const key of keys) {
    const v = o[key];
    if (typeof v === "number" && Number.isFinite(v)) {
      return v;
    }
    if (typeof v === "string" && v.trim()) {
      const n = Number(v);
      if (Number.isFinite(n)) {
        return n;
      }
    }
  }
  return undefined;
}

function clampUsedPct(n: number): number {
  return Math.min(100, Math.max(0, Math.round(n * 10) / 10));
}

function parseResetsAt(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) {
    return undefined;
  }
  const t = Date.parse(raw);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

export function parseCursorUsageSummary(body: unknown): {
  windows: QuotaWindowSnapshot[];
  planLabel?: string;
  membershipType?: string;
} {
  const root = body as Record<string, unknown>;
  const membershipType =
    typeof root.membershipType === "string"
      ? root.membershipType
      : typeof root.membership_type === "string"
        ? root.membership_type
        : undefined;

  const individual =
    (root.individualUsage as Record<string, unknown> | undefined) ??
    (root.individual_usage as Record<string, unknown> | undefined);

  const plan = individual?.plan as Record<string, unknown> | undefined;
  const totalDirect = pickNumber(plan, [
    "totalPercentUsed",
    "total_percent_used",
  ]);
  const autoPct = pickNumber(plan, ["autoPercentUsed", "auto_percent_used"]);
  const apiPct = pickNumber(plan, ["apiPercentUsed", "api_percent_used"]);
  const used = pickNumber(plan, ["used", "totalSpend", "total_spend"]);
  const limit = pickNumber(plan, ["limit"]);
  const ratioPct =
    used !== undefined && limit !== undefined && limit > 0
      ? (used / limit) * 100
      : undefined;
  let primaryPct: number | undefined =
    totalDirect ?? ratioPct ?? undefined;
  if (primaryPct === undefined) {
    const maxAutoApi = Math.max(autoPct ?? 0, apiPct ?? 0);
    if (maxAutoApi > 0 || autoPct !== undefined || apiPct !== undefined) {
      primaryPct = maxAutoApi;
    }
  }

  const overall = individual?.overall as Record<string, unknown> | undefined;
  if (primaryPct === undefined || primaryPct <= 0) {
    const oUsed = pickNumber(overall, ["used"]);
    const oLimit = pickNumber(overall, ["limit"]);
    if (oUsed !== undefined && oLimit !== undefined && oLimit > 0) {
      primaryPct = (oUsed / oLimit) * 100;
    }
  }

  const team = root.teamUsage as Record<string, unknown> | undefined;
  const pooled = team?.pooled as Record<string, unknown> | undefined;
  if (primaryPct === undefined) {
    primaryPct = pickNumber(pooled, [
      "totalPercentUsed",
      "used_percent",
      "utilization",
    ]);
  }

  const resetsAt =
    parseResetsAt(root.billingCycleEnd) ??
    parseResetsAt(root.billing_cycle_end);

  const windows: QuotaWindowSnapshot[] = [];
  if (primaryPct !== undefined) {
    const usedPct = clampUsedPct(primaryPct);
    windows.push({
      id: "plan",
      label: "套餐周期",
      usedPct,
      remainingPct: clampUsedPct(100 - usedPct),
      ...(resetsAt ? { resetsAt } : {}),
    });
  }

  const onDemand = individual?.onDemand as Record<string, unknown> | undefined;
  const odPct = pickNumber(onDemand, [
    "totalPercentUsed",
    "used_percent",
    "utilization",
  ]);
  if (odPct !== undefined) {
    const usedPct = clampUsedPct(odPct);
    windows.push({
      id: "on_demand",
      label: "按需",
      usedPct,
      remainingPct: clampUsedPct(100 - usedPct),
    });
  }

  return {
    windows,
    ...(membershipType ? { planLabel: membershipType, membershipType } : {}),
  };
}