import { formatTokens, formatUsd } from "./format.js";
import {
  durationFromMeta,
  formatDurationMs,
  shortSessionId,
} from "./session-meta.js";
import type { SessionDetailMeta, SessionId } from "../types.js";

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

  parts.push(`${input.messageCount} 条消息`);

  const files =
    input.filesChanged ??
    input.meta?.filesChanged;
  if (files !== undefined && files > 0) {
    parts.push(`${files} 个文件已更改`);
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
  const lines: string[] = [`会话 ID：${input.sessionId}`];
  const models = input.meta?.modelsUsed?.filter(Boolean) ?? [];
  if (models.length > 0) {
    lines.push(`模型：${[...new Set(models)].join(", ")}`);
  }
  lines.push(`消息：${input.messageCount} 条`);
  const files =
    input.filesChanged ?? input.meta?.filesChanged;
  if (files !== undefined && files > 0) {
    lines.push(`更改文件：${files}`);
  }
  const meta = input.meta ?? null;
  const total =
    (meta?.inputTokens ?? 0) +
    (meta?.outputTokens ?? 0) +
    (meta?.cacheReadTokens ?? 0) +
    (meta?.cacheCreationTokens ?? 0);
  if (total > 0) {
    const bits = [`Token 合计 ${formatTokens(total)}`];
    if (meta?.inputTokens) bits.push(`输入 ${formatTokens(meta.inputTokens)}`);
    if (meta?.outputTokens) bits.push(`输出 ${formatTokens(meta.outputTokens)}`);
    if (meta?.cacheReadTokens) {
      bits.push(`缓存读 ${formatTokens(meta.cacheReadTokens)}`);
    }
    if (meta?.cacheCreationTokens) {
      bits.push(`缓存写 ${formatTokens(meta.cacheCreationTokens)}`);
    }
    lines.push(bits.join(" · "));
  }
  if (meta?.totalCost !== undefined && meta.totalCost > 0) {
    lines.push(`费用：${formatUsd(meta.totalCost)}`);
  }
  if (meta?.startTime) {
    lines.push(`开始：${meta.startTime}`);
  }
  if (meta?.endTime) {
    lines.push(`结束：${meta.endTime}`);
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
    bits.push(`Token ${formatTokens(total)}`);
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

/** Session-wide token totals (not a context-window snapshot). */
export function sessionCumulativeUsageLabel(
  meta: SessionDetailMeta | null | undefined,
  totalTurns: number,
): string | null {
  if (!meta) return totalTurns > 0 ? `${totalTurns} 轮` : null;
  const total =
    (meta.inputTokens ?? 0) +
    (meta.outputTokens ?? 0) +
    (meta.cacheReadTokens ?? 0) +
    (meta.cacheCreationTokens ?? 0);
  const parts: string[] = [];
  if (total > 0) {
    parts.push(`累计 ${formatTokens(total)}`);
  }
  if (totalTurns > 0) {
    parts.push(`${totalTurns} 轮`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}