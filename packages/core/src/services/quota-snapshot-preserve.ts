import type { PrimaryProviderId, QuotaSnapshot } from "../types.js";
import type { ProviderQuotaResult } from "./quota-fetch-types.js";
import { parseQuotaResultFromSnapshot } from "./quota-snapshot-parse.js";

export function mergeQuotaResultWithPriorSnapshot(
  result: ProviderQuotaResult,
  prior: QuotaSnapshot | undefined,
): ProviderQuotaResult {
  if (result.status === "ok" || !prior) {
    return result;
  }
  const priorResult = parseQuotaResultFromSnapshot(prior);
  if (!priorResult || priorResult.windows.length === 0) {
    return result;
  }
  const note =
    result.message?.trim() ||
    `刷新失败，已保留 ${formatDataAge(prior.recordedAt)} 的有效配额快照`;
  return {
    ...priorResult,
    status: "error",
    reason: result.reason ?? priorResult.reason,
    message: note.includes("保留") ? note : `刷新失败，已保留上次快照：${note}`,
    recordedAt: new Date().toISOString(),
    planLabel: result.planLabel ?? priorResult.planLabel,
    windows: priorResult.windows,
  };
}

function formatDataAge(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) {
    return "上次";
  }
  const mins = Math.floor((Date.now() - t) / 60_000);
  if (mins < 60) {
    return mins <= 1 ? "刚刚" : `${mins} 分钟前`;
  }
  const h = Math.floor(mins / 60);
  return h < 48 ? `${h} 小时前` : "历史";
}

export function persistableProviders(): PrimaryProviderId[] {
  return ["cursor", "claude", "codex", "antigravity", "grok"];
}