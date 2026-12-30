import { formatTokens, formatUsd } from "./format.js";
import { t } from "./i18n.js";
import {
  durationFromMeta,
  formatDurationMs,
  shortSessionId,
} from "./session-meta.js";
import type { SessionDetailMeta, SessionId, SessionTurn } from "../types.js";

function metaTokenTotal(meta: SessionDetailMeta | null | undefined): number {
  if (!meta) return 0;
  return (
    (meta.inputTokens ?? 0) +
    (meta.outputTokens ?? 0) +
    (meta.cacheReadTokens ?? 0) +
    (meta.cacheCreationTokens ?? 0)
  );
}

/** Cache read share of all token columns (matches dashboard cache hit formula). */
export function sessionCacheHitPercent(
  meta: SessionDetailMeta | null | undefined,
): number | null {
  if (!meta) return null;
  const read = meta.cacheReadTokens ?? 0;
  const total = metaTokenTotal(meta);
  if (total <= 0 || read <= 0) return null;
  return (read / total) * 100;
}

export function formatSessionDetailMetaLine(input: {
  sessionId: SessionId;
  meta: SessionDetailMeta | null | undefined;
  messageCount: number;
  filesChanged?: number;
}): string {
  const parts: string[] = [shortSessionId(input.sessionId)];

  const modelsLabel = formatModelsLabel(input.meta?.modelsUsed);
  if (modelsLabel) {
    parts.push(modelsLabel);
  }

  parts.push(t("meta.messages", { n: input.messageCount }));

  const files =
    input.filesChanged ??
    input.meta?.filesChanged;
  if (files !== undefined && files > 0) {
    parts.push(t("meta.filesChanged", { n: files }));
  }

  const duration = durationLabelForMeta(input.meta ?? null, input.messageCount);
  if (duration) {
    parts.push(duration);
  }

  const tokenBits = tokenCostBits(input.meta ?? null);
  if (tokenBits) {
    parts.push(tokenBits);
  }

  return parts.join(" · ");
}

export function sessionDetailMetaTooltip(input: {
  sessionId: SessionId;
  meta: SessionDetailMeta | null | undefined;
  messageCount: number;
  filesChanged?: number;
}): string {
  const lines: string[] = [t("meta.sessionIdLine", { id: input.sessionId })];
  const models = input.meta?.modelsUsed?.filter(Boolean) ?? [];
  if (models.length > 0) {
    lines.push(t("meta.modelsLine", { models: [...new Set(models)].join(", ") }));
  }
  lines.push(t("meta.messagesLine", { n: input.messageCount }));
  const files =
    input.filesChanged ?? input.meta?.filesChanged;
  if (files !== undefined && files > 0) {
    lines.push(t("meta.changedFilesLine", { n: files }));
  }
  const meta = input.meta ?? null;
  const total =
    (meta?.inputTokens ?? 0) +
    (meta?.outputTokens ?? 0) +
    (meta?.cacheReadTokens ?? 0) +
    (meta?.cacheCreationTokens ?? 0);
  if (total > 0) {
    const bits = [t("meta.tokenTotal", { v: formatTokens(total) })];
    if (meta?.inputTokens) bits.push(t("meta.tokenInput", { v: formatTokens(meta.inputTokens) }));
    if (meta?.outputTokens) {
      bits.push(t("meta.tokenOutput", { v: formatTokens(meta.outputTokens) }));
    }
    if (meta?.cacheReadTokens) {
      bits.push(t("meta.tokenCacheRead", { v: formatTokens(meta.cacheReadTokens) }));
    }
    if (meta?.cacheCreationTokens) {
      bits.push(t("meta.tokenCacheWrite", { v: formatTokens(meta.cacheCreationTokens) }));
    }
    lines.push(bits.join(" · "));
  }
  if (meta?.totalCost !== undefined && meta.totalCost > 0) {
    lines.push(t("meta.costLine", { v: formatUsd(meta.totalCost) }));
  }
  if (meta?.startTime) {
    lines.push(t("meta.startLine", { v: meta.startTime }));
  }
  if (meta?.endTime) {
    lines.push(t("meta.endLine", { v: meta.endTime }));
  }
  return lines.join("\n");
}

function formatModelsLabel(models: string[] | undefined): string | undefined {
  if (!models?.length) return undefined;
  const unique = [...new Set(models.map((m) => m.trim()).filter(Boolean))];
  if (unique.length === 0) return undefined;
  if (unique.length <= 2) return unique.join(", ");
  return `${unique.slice(0, 2).join(", ")} +${unique.length - 2}`;
}

function durationLabelForMeta(meta: SessionDetailMeta | null, messageCount: number): string | undefined {
  const label = durationFromMeta(meta, messageCount);
  if (!label || label === "—") return undefined;
  if (label.endsWith(" turns")) {
    const n = parseInt(label, 10);
    return Number.isFinite(n) ? `${n}m` : undefined;
  }
  if (/^\d+m$/.test(label) || /^\d+h \d+m$/.test(label)) return label;
  const ms = meta?.durationMs;
  if (ms && ms > 0) {
    const short = formatDurationMs(ms);
    if (short !== "—") return short;
  }
  return undefined;
}

function tokenCostBits(meta: SessionDetailMeta | null): string | undefined {
  if (!meta) return undefined;
  const total =
    (meta.inputTokens ?? 0) +
    (meta.outputTokens ?? 0) +
    (meta.cacheReadTokens ?? 0) +
    (meta.cacheCreationTokens ?? 0);
  const bits: string[] = [];
  if (total > 0) {
    bits.push(t("meta.tokenInline", { v: formatTokens(total) }));
  }
  if (meta.totalCost !== undefined && meta.totalCost > 0) {
    bits.push(formatUsd(meta.totalCost));
  }
  return bits.length > 0 ? bits.join(" ") : undefined;
}

export function sessionContextUsage(meta: SessionDetailMeta | null | undefined): {
  used: number;
  window: number;
  pct: number;
} | null {
  if (!meta) return null;
  const used = meta.contextUsedTokens;
  const window = meta.contextWindow;
  if (used === undefined || used <= 0 || window === undefined || window <= 0) {
    return null;
  }
  const pct = Math.min(100, (used / window) * 100);
  return { used, window, pct };
}

/** Bottom usage bar: context snapshot or cumulative tokens + cache / cost / turns. */
export function sessionCumulativeUsageLabel(
  meta: SessionDetailMeta | null | undefined,
  totalTurns: number,
): string | null {
  const context = sessionContextUsage(meta);
  const parts: string[] = [];
  if (context) {
    parts.push(
      `${formatTokens(context.used)} / ${formatTokens(context.window)}`,
    );
  } else {
    const total = metaTokenTotal(meta);
    if (total > 0) {
      parts.push(t("meta.cumulative", { v: formatTokens(total) }));
    }
  }
  const cachePct = sessionCacheHitPercent(meta);
  if (cachePct !== null) {
    parts.push(t("meta.cachePct", { n: Math.round(cachePct) }));
  }
  if (meta?.totalCost !== undefined && meta.totalCost > 0) {
    parts.push(formatUsd(meta.totalCost));
  }
  if (totalTurns > 0) {
    parts.push(t("meta.turns", { n: totalTurns }));
  }
  if (parts.length > 0) return parts.join(" · ");
  return totalTurns > 0 ? t("meta.turns", { n: totalTurns }) : null;
}

/** Per-turn cumulative token totals for sparkline (skips turns with no token columns). */
export function turnTokenSparklineSeries(turns: SessionTurn[]): number[] {
  const series: number[] = [];
  let cumulative = 0;
  for (const t of turns) {
    const step =
      (t.input_tokens ?? 0) +
      (t.output_tokens ?? 0) +
      (t.cache_read_tokens ?? 0);
    if (step <= 0) continue;
    cumulative += step;
    series.push(cumulative);
  }
  return series;
}

export function buildSparklinePolyline(
  values: number[],
  width = 56,
  height = 18,
  pad = 2,
): string | null {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const lastIdx = values.length - 1;
  return values
    .map((v, i) => {
      const x = pad + (i / lastIdx) * (width - pad * 2);
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}