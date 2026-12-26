import {
  decodeGrpcWebMessage,
  protobufFieldBytes,
  readVarint,
  varintFieldToNumber,
} from "./protobuf-lite.js";
import type { QuotaWindowSnapshot } from "./quota-fetch-types.js";

export const GROK_CREDITS_RPC_URL =
  "https://grok.com/grok_api_v2.GrokBuildBilling/GetGrokCreditsConfig";

/** Best-effort decode of GetGrokCreditsConfig response (field numbers from desktop client). */
export function parseGrokCreditsConfigProtobuf(message: Uint8Array): {
  usedPct?: number;
  cycleStartSec?: number;
  cycleResetSec?: number;
} {
  const configBytes = protobufFieldBytes(message, 1, 2);
  const target = configBytes ?? message;

  let usedPct: number | undefined;
  const usageFracBytes = protobufFieldBytes(target, 7, 0);
  if (usageFracBytes) {
    const frac = varintFieldToNumber(usageFracBytes);
    if (frac !== undefined && frac <= 1000) {
      usedPct =
        frac <= 1
          ? Math.round(frac * 1000) / 10
          : Math.round(frac * 10) / 10;
    }
  }
  if (usedPct === undefined) {
    const pctBytes = protobufFieldBytes(target, 8, 0);
    const direct = pctBytes ? varintFieldToNumber(pctBytes) : undefined;
    if (direct !== undefined) {
      usedPct = Math.round(direct * 10) / 10;
    }
  }

  const periodBytes = protobufFieldBytes(target, 9, 2);
  let cycleStartSec: number | undefined;
  let cycleResetSec: number | undefined;
  if (periodBytes) {
    const startBytes = protobufFieldBytes(periodBytes, 1, 0);
    const endBytes = protobufFieldBytes(periodBytes, 2, 0);
    cycleStartSec = startBytes ? readVarint(startBytes, 0)?.value : undefined;
    cycleResetSec = endBytes ? readVarint(endBytes, 0)?.value : undefined;
    if (cycleStartSec !== undefined && cycleStartSec > 10_000_000_000) {
      cycleStartSec = Math.floor(cycleStartSec / 1000);
    }
    if (cycleResetSec !== undefined && cycleResetSec > 10_000_000_000) {
      cycleResetSec = Math.floor(cycleResetSec / 1000);
    }
  }

  return { usedPct, cycleStartSec, cycleResetSec };
}

export function parseGrokCreditsGrpcWebBody(body: Uint8Array): QuotaWindowSnapshot[] {
  const message = decodeGrpcWebMessage(body);
  if (!message) {
    return [];
  }
  const parsed = parseGrokCreditsConfigProtobuf(message);
  if (parsed.usedPct === undefined && !parsed.cycleResetSec) {
    return [];
  }
  const usedPct = parsed.usedPct;
  const resetsAt =
    parsed.cycleResetSec !== undefined
      ? new Date(parsed.cycleResetSec * 1000).toISOString()
      : undefined;
  return [
    {
      id: "credits",
      label: "积分周期",
      ...(usedPct !== undefined
        ? {
            usedPct,
            remainingPct: Math.min(
              100,
              Math.max(0, Math.round((100 - usedPct) * 10) / 10),
            ),
          }
        : {}),
      ...(resetsAt ? { resetsAt } : {}),
    },
  ];
}