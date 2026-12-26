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

function pushPctWindow(
  windows: QuotaWindowSnapshot[],
  id: string,
  label: string,
  pct: number | undefined,
  resetsAt?: string,
): void {
  if (pct === undefined) {
    return;
  }
  const usedPct = clampUsedPct(pct);
  windows.push({
    id,
    label,
    usedPct,
    remainingPct: clampUsedPct(100 - usedPct),
    ...(resetsAt ? { resetsAt } : {}),
  });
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

  const resetsAt =
    parseResetsAt(root.billingCycleEnd) ??
    parseResetsAt(root.billing_cycle_end);

  const windows: QuotaWindowSnapshot[] = [];

  const includedPct = totalDirect ?? ratioPct;
  if (includedPct !== undefined) {
    pushPctWindow(
      windows,
      "plan_included",
      "套餐内额度（Included）",
      includedPct,
      resetsAt,
    );
  } else if (autoPct !== undefined || apiPct !== undefined) {
    pushPctWindow(
      windows,
      "plan_auto",
      "Auto（编辑器）",
      autoPct,
      resetsAt,
    );
    pushPctWindow(
      windows,
      "plan_api",
      "API",
      apiPct,
      resetsAt,
    );
  } else {
    const overall = individual?.overall as Record<string, unknown> | undefined;
    const oUsed = pickNumber(overall, ["used"]);
    const oLimit = pickNumber(overall, ["limit"]);
    if (oUsed !== undefined && oLimit !== undefined && oLimit > 0) {
      pushPctWindow(
        windows,
        "plan_included",
        "套餐内额度（Included）",
        (oUsed / oLimit) * 100,
        resetsAt,
      );
    }
  }

  if (windows.length === 0) {
    const team = root.teamUsage as Record<string, unknown> | undefined;
    const pooled = team?.pooled as Record<string, unknown> | undefined;
    const pooledPct = pickNumber(pooled, [
      "totalPercentUsed",
      "used_percent",
      "utilization",
    ]);
    pushPctWindow(
      windows,
      "plan_included",
      "套餐内额度（Included）",
      pooledPct,
      resetsAt,
    );
  }

  const onDemand = individual?.onDemand as Record<string, unknown> | undefined;
  const odPct = pickNumber(onDemand, [
    "totalPercentUsed",
    "used_percent",
    "utilization",
  ]);
  const odResets =
    parseResetsAt(onDemand?.billingCycleEnd) ??
    parseResetsAt(onDemand?.billing_cycle_end);
  pushPctWindow(
    windows,
    "on_demand",
    "按量额度（On-Demand）",
    odPct,
    odResets,
  );

  return {
    windows,
    ...(membershipType ? { planLabel: membershipType, membershipType } : {}),
  };
}