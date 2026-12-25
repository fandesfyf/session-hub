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

export function recordQuotaRefreshResults(
  db: SessionHubDatabase,
  results: ProviderQuotaResult[],
): void {
  for (const result of results) {
    if (result.provider === "codex" && result.status !== "ok") {
      const indexed = db.getLatestQuota("codex");
      const fallback = codexFallbackFromIndexedSnapshot(indexed);
      if (fallback) {
        db.recordQuotaSnapshot(providerQuotaResultToSnapshot(fallback));
        continue;
      }
    }
    db.recordQuotaSnapshot(providerQuotaResultToSnapshot(result));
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