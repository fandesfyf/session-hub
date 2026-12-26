import type { ProviderId, QuotaSnapshot } from "../types.js";
import { type SessionHubDatabase } from "../db/database.js";
import {
  buildCursorQuotaSnapshotFromMembership,
  lookupCursorMembershipSnapshot,
} from "../providers/cursor-composer.js";
import {
  codexFallbackFromIndexedSnapshot,
  providerQuotaResultToSnapshot,
  QUOTA_PROVIDER_ORDER,
  type ProviderQuotaResult,
} from "./quota-fetcher.js";
import { loadLatestCodexRolloutRateLimits } from "./quota-codex-local.js";
import {
  providerResultFromCodexRateLimits,
} from "./quota-codex-rate-limits.js";
import { mergeQuotaResultWithPriorSnapshot } from "./quota-snapshot-preserve.js";

function codexFallbackBeforePersist(
  db: SessionHubDatabase,
  result: ProviderQuotaResult,
): ProviderQuotaResult | undefined {
  if (result.status === "ok") {
    return undefined;
  }
  const local = loadLatestCodexRolloutRateLimits();
  if (local) {
    const built = providerResultFromCodexRateLimits({
      limits: local.limits,
      recordedAt: local.recordedAt,
      message: "刷新失败，已保留本机 Codex rollout 额度快照",
    });
    if (built.windows.length > 0) {
      return {
        provider: "codex",
        status: "ok",
        message: "刷新失败，已保留本机 Codex rollout 额度快照",
        windows: built.windows,
        recordedAt: local.recordedAt,
      };
    }
  }
  for (const snap of db.getRecentQuotaSnapshots("codex", 12)) {
    const fallback = codexFallbackFromIndexedSnapshot(snap);
    if (fallback) {
      return mergeQuotaResultWithPriorSnapshot(
        {
          ...fallback,
          status: "error",
          message: fallback.message ?? "刷新失败，已保留最近有效 Codex 快照",
        },
        snap,
      );
    }
  }
  return undefined;
}

function preservePriorOnFailure(
  db: SessionHubDatabase,
  result: ProviderQuotaResult,
): ProviderQuotaResult {
  if (result.status === "ok") {
    return result;
  }
  const prior = db.getLatestQuota(result.provider);
  if (!prior) {
    return result;
  }
  return mergeQuotaResultWithPriorSnapshot(result, prior);
}

export function recordQuotaRefreshResults(
  db: SessionHubDatabase,
  results: ProviderQuotaResult[],
): void {
  for (let result of results) {
    if (result.provider === "codex" && result.status !== "ok") {
      const fallback = codexFallbackBeforePersist(db, result);
      if (fallback) {
        db.recordQuotaSnapshot(providerQuotaResultToSnapshot(fallback));
        continue;
      }
    }
    if (result.status !== "ok") {
      result = preservePriorOnFailure(db, result);
    }
    const snapshot = providerQuotaResultToSnapshot(result);
    db.recordQuotaSnapshot(snapshot);
  }
}

export function listQuotaSnapshotsForUsage(
  db: SessionHubDatabase,
): Array<{
  provider: ProviderId;
  recorded_at: string;
  used_pct?: number;
  resets_at?: string;
  raw_json: string;
}> {
  const out: Array<{
    provider: ProviderId;
    recorded_at: string;
    used_pct?: number;
    resets_at?: string;
    raw_json: string;
  }> = [];

  for (const provider of QUOTA_PROVIDER_ORDER) {
    let snap = db.getLatestQuota(provider);
    if (provider === "cursor" && !snap) {
      const membership = lookupCursorMembershipSnapshot();
      if (membership) {
        snap = buildCursorQuotaSnapshotFromMembership(membership) as QuotaSnapshot;
      }
    }
    if (provider === "codex" && !snap) {
      /* no indexed data */
    }
    if (!snap) {
      continue;
    }
    out.push({
      provider: snap.provider,
      recorded_at: snap.recordedAt,
      ...(snap.usedPct !== undefined ? { used_pct: snap.usedPct } : {}),
      ...(snap.resetsAt ? { resets_at: snap.resetsAt } : {}),
      raw_json: snap.rawJson,
    });
  }

  return out;
}