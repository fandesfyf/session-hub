import type { QuotaSnapshot } from "../types.js";
import type {
  ProviderQuotaResult,
  QuotaWindowSnapshot,
} from "./quota-fetch-types.js";

export function parseQuotaResultFromSnapshot(
  snap: QuotaSnapshot,
): ProviderQuotaResult | undefined {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(snap.rawJson) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  const windows = Array.isArray(parsed.windows)
    ? (parsed.windows as QuotaWindowSnapshot[]).filter(
        (w) => w && typeof w === "object",
      )
    : [];
  const hasUsed =
    windows.some((w) => w.usedPct !== undefined) ||
    snap.usedPct !== undefined;
  if (!hasUsed) {
    return undefined;
  }
  const statusRaw = parsed.status;
  const status =
    statusRaw === "ok" ||
    statusRaw === "error" ||
    statusRaw === "not_logged_in" ||
    statusRaw === "unsupported" ||
    statusRaw === "disabled"
      ? statusRaw
      : "ok";
  return {
    provider: snap.provider as ProviderQuotaResult["provider"],
    status,
    windows:
      windows.length > 0
        ? windows
        : [
            {
              id: "primary",
              label: "主窗口",
              ...(snap.usedPct !== undefined ? { usedPct: snap.usedPct } : {}),
              ...(snap.resetsAt ? { resetsAt: snap.resetsAt } : {}),
            },
          ],
    recordedAt: snap.recordedAt,
    ...(typeof parsed.planLabel === "string"
      ? { planLabel: parsed.planLabel }
      : typeof parsed.membershipType === "string"
        ? { planLabel: parsed.membershipType }
        : {}),
    ...(typeof parsed.message === "string" ? { message: parsed.message } : {}),
  };
}