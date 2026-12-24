import { useMemo } from "react";
import { ActivityTrendChart } from "../components/ActivityTrendChart.js";
import { ProviderGlyph } from "../components/icons.js";
import type { BridgeSend } from "../app-state.js";
import { formatTokens, formatUsd } from "../lib/format.js";
import {
  PRIMARY_PROVIDER_IDS,
  type ProviderId,
  type UsageDashboardPayload,
  type WebviewLayoutMode,
} from "../types.js";
import { nextRequestId } from "../bridge.js";

export function DashboardView({
  data,
  send,
  onRefresh,
  timeframe = "all",
  onTimeframeChange,
  layoutMode = "panel",
}: {
  data: UsageDashboardPayload | null;
  send: BridgeSend;
  onRefresh: () => void;
  timeframe?: "7d" | "30d" | "all";
  onTimeframeChange?: (tf: "7d" | "30d" | "all") => void;
  layoutMode?: WebviewLayoutMode;
}) {
  const noLocalTokens = new Set(data?.providers_without_local_tokens ?? ["grok"]);
  const totals = useMemo(() => {
    if (!data) return null;
    if (data.totals) return data.totals;
    let session_count = 0;
    let total_tokens = 0;
    let estimated_cost_usd = 0;
    for (const b of data.buckets) {
      session_count += b.session_count;
      total_tokens +=
        b.input_tokens +
        b.output_tokens +
        b.cache_read_tokens +
        b.cache_creation_tokens;
      estimated_cost_usd += b.estimated_cost_usd;
    }
    return { session_count, total_tokens, estimated_cost_usd };
  }, [data]);

  const byModel = useMemo(() => {
    if (!data) return [];
    const source =
      data.model_buckets && data.model_buckets.length > 0
        ? data.model_buckets
        : data.buckets;
    return [...source].sort(
      (a, b) =>
        b.input_tokens +
        b.output_tokens -
        (a.input_tokens + a.output_tokens),
    );
  }, [data]);

  const maxBar = byModel[0]
    ? byModel[0].input_tokens + byModel[0].output_tokens
    : 1;

  const heat = data?.activity_by_day ?? {};
  const heatDays = Object.keys(heat).sort();

  const cacheHitPct = useMemo(() => {
    if (!data) return null;
    let read = 0;
    let total = 0;
    for (const b of data.buckets) {
      read += b.cache_read_tokens;
      total += b.input_tokens + b.output_tokens + b.cache_read_tokens + b.cache_creation_tokens;
    }
    if (total === 0) return null;
    return (read / total) * 100;
  }, [data]);

  const byProvider = useMemo(() => {
    if (!data?.by_provider) return [];
    return PRIMARY_PROVIDER_IDS.map((p) => ({
      provider: p,
      ...(data.by_provider![p] ?? { tokens: 0, cost_usd: 0, session_count: 0 }),
    })).filter((x) => x.session_count > 0);
  }, [data]);

  const maxProv =
    byProvider.reduce((m, x) => Math.max(m, x.tokens), 0) || 1;

  const cursorInMix = Boolean(data?.by_provider?.cursor?.session_count);
  const tokenNote =
    "Cursor 等来源的 token 来自本机 composerData 上下文占用估算快照，拆成输入/输出仅为展示，不是官方账单累计值。";

  return (
    <div className="dashboard-view view-page">
      <div className="dashboard-toolbar">
        <div className="segmented">
          {(
            [
              ["7d", "7 天"],
              ["30d", "30 天"],
              ["all", "全部"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={timeframe === id ? "seg active" : "seg"}
              onClick={() => onTimeframeChange?.(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="btn" onClick={onRefresh}>
          刷新
        </button>
        {layoutMode === "sidebar" ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              send({ type: "panel/open", requestId: nextRequestId(), view: "dashboard" })
            }
          >
            在主面板打开
          </button>
        ) : null}
      </div>

      {!data ? (
        <p className="muted">等待宿主推送 usage/dashboard…</p>
      ) : (
        <>
          <div className="stat-cards kpi-grid">
            <StatCard label="会话数" value={String(totals?.session_count ?? "—")} />
            <StatCard
              label="总 Token"
              value={formatTokens(totals?.total_tokens)}
              hint={cursorInMix ? tokenNote : undefined}
            />
            <StatCard label="估算费用" value={formatUsd(totals?.estimated_cost_usd)} />
            <StatCard
              label="缓存命中"
              value={cacheHitPct !== null ? `${cacheHitPct.toFixed(0)}%` : "—"}
            />
          </div>

          <section className="chart-section">
            <h2>活跃趋势</h2>
            <ActivityTrendChart data={data} />
          </section>

          {cursorInMix ? (
            <p className="muted dashboard-token-hint" title={tokenNote}>
              {tokenNote}
            </p>
          ) : null}

          {byProvider.length > 0 ? (
            <section className="chart-section">
              <h2>按 Provider</h2>
              <div className="bar-chart">
                {byProvider.map((row) => {
                  const pct = Math.max(4, (row.tokens / maxProv) * 100);
                  const tokenLabel =
                    row.tokens === 0 && noLocalTokens.has(row.provider)
                      ? `无 token 记录 · ${row.session_count.toLocaleString()} 会话`
                      : formatTokens(row.tokens);
                  const rowTitle =
                    row.provider === "cursor" ? tokenNote : undefined;
                  return (
                    <div key={row.provider} className="bar-row">
                      <span
                        className="bar-label provider-label"
                        title={rowTitle}
                      >
                        <ProviderGlyph provider={row.provider} size={12} />
                        {row.provider}
                      </span>
                      <span className="bar-track">
                        <span
                          className="bar-fill"
                          style={{ width: `${row.tokens > 0 ? pct : 4}%` }}
                        />
                      </span>
                      <span className="bar-value tabular">{tokenLabel}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section className="chart-section">
            <h2>按模型</h2>
            <div className="bar-chart">
              {byModel.map((b) => {
                const v = b.input_tokens + b.output_tokens;
                const pct = Math.max(4, (v / maxBar) * 100);
                return (
                  <div key={b.key} className="bar-row">
                    <span className="bar-label">{b.key}</span>
                    <span className="bar-track">
                      <span className="bar-fill" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="bar-value">{formatTokens(v)}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="chart-section">
            <h2>活跃度热力图</h2>
            <>
              {heatDays.length === 0 ? (
                <p className="muted">暂无按日活跃数据</p>
              ) : (
                <div className="heatmap-grid">
                  {heatDays.map((day) => {
                    const level = heat[day] ?? 0;
                    const intensity = Math.min(4, level);
                    return (
                      <span
                        key={day}
                        className={`heat-cell l${intensity}`}
                        title={`${day}: ${level}`}
                      />
                    );
                  })}
                </div>
              )}
            </>
          </section>

          <section className="quota-section">
            <h2>套餐与额度</h2>
            <div className="quota-cards">
              {(data.quota_snapshots ?? [])
                .filter((q) => q.provider === "cursor")
                .map((q) => (
                  <CursorPlanCard key={q.recorded_at} snapshot={q} />
                ))}
              {(data.quota_snapshots ?? [])
                .filter((q) => q.provider === "codex")
                .map((q) => (
                  <QuotaCard key={q.recorded_at} snapshot={q} />
                ))}
              {(data.quota_snapshots ?? []).length === 0 ? (
                <p className="muted">本机暂无套餐/额度快照</p>
              ) : null}
            </div>
            <p className="muted quota-hint">
              Cursor 剩余账单额度默认不在本地库；此处仅展示本机可读套餐类型。精确用量需用户另行授权远程
              API。
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
}) {
  return (
    <div className="stat-card" title={hint}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
    </div>
  );
}

function CursorPlanCard({
  snapshot,
}: {
  snapshot: NonNullable<UsageDashboardPayload["quota_snapshots"]>[number];
}) {
  let membership = "—";
  let note = "";
  try {
    const raw = JSON.parse(snapshot.raw_json) as {
      membershipType?: string;
      subscriptionStatus?: string;
      note?: string;
    };
    membership = raw.membershipType ?? "—";
    if (raw.subscriptionStatus) {
      membership += ` (${raw.subscriptionStatus})`;
    }
    note = raw.note ?? "";
  } catch {
    membership = snapshot.raw_json.slice(0, 80);
  }
  return (
    <div className="quota-card">
      <span className="quota-provider">
        <ProviderGlyph provider="cursor" size={14} /> Cursor 套餐
      </span>
      <div className="quota-value">{membership}</div>
      {note ? <p className="muted quota-note">{note}</p> : null}
    </div>
  );
}

function QuotaCard({
  snapshot,
}: {
  snapshot: {
    provider: ProviderId;
    recorded_at: string;
    used_pct?: number;
    resets_at?: string;
    raw_json: string;
  };
}) {
  const pct = resolveQuotaUsedPct(snapshot);
  return (
    <div className="quota-card">
      <div className="quota-head">
        <strong>{snapshot.provider}</strong>
        <span className="muted">{new Date(snapshot.recorded_at).toLocaleString()}</span>
      </div>
      {pct !== undefined ? (
        <>
          <div className="quota-bar">
            <div className="quota-fill" style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
          <div className="quota-foot">
            已用 {pct}%{" "}
            {snapshot.resets_at
              ? `· 重置 ${new Date(snapshot.resets_at).toLocaleString()}`
              : ""}
          </div>
        </>
      ) : (
        <div className="quota-foot muted">已用 —</div>
      )}
    </div>
  );
}

function resolveQuotaUsedPct(snapshot: {
  used_pct?: number;
  raw_json: string;
}): number | undefined {
  if (snapshot.used_pct !== undefined && snapshot.used_pct !== null) {
    return snapshot.used_pct;
  }
  try {
    const raw = JSON.parse(snapshot.raw_json) as {
      primary?: { used_percent?: number; usedPercent?: number };
      rate_limits?: { primary?: { used_percent?: number; usedPercent?: number } };
    };
    const primary = raw.primary ?? raw.rate_limits?.primary;
    const used = primary?.used_percent ?? primary?.usedPercent;
    if (typeof used === "number" && Number.isFinite(used)) {
      return used;
    }
  } catch {
    return undefined;
  }
  return undefined;
}