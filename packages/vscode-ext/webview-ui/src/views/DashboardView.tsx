import { useMemo } from "react";
import { ActivityTrendChart } from "../components/ActivityTrendChart.js";
import { ChartTooltipPortal, useChartTooltip } from "../components/ChartTooltip.js";
import { ProviderGlyph } from "../components/icons.js";
import type { BridgeSend } from "../app-state.js";
import { bucketTokenTotal, dayStatsFromDashboard } from "../lib/dashboard-day-stats.js";
import {
  codexQuotaMissingPctNote,
  quotaUsedPctFromSnapshot,
} from "../lib/dashboard-quota.js";
import { formatTokens, formatUsd } from "../lib/format.js";
import {
  PRIMARY_PROVIDER_IDS,
  type ProviderId,
  type UsageBucket,
  type UsageDashboardPayload,
  type WebviewLayoutMode,
} from "../types.js";
import { nextRequestId } from "../bridge.js";

export function DashboardView({
  data,
  send,
  onRefresh,
  timeframe = "30d",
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
  const chartTip = useChartTooltip();
  const dayStats = useMemo(() => dayStatsFromDashboard(data), [data]);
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
      (a, b) => modelBarMetric(b) - modelBarMetric(a),
    );
  }, [data]);

  const maxBar =
    byModel.reduce((m, b) => Math.max(m, modelBarMetric(b)), 0) || 1;

  const heat = data?.activity_by_day ?? {};
  const heatDays = Object.keys(heat).sort();
  const heatMax = heatDays.reduce((m, d) => Math.max(m, heat[d] ?? 0), 0);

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
    byProvider.reduce(
      (m, x) => Math.max(m, x.tokens > 0 ? x.tokens : x.session_count),
      0,
    ) || 1;

  const cursorInMix = Boolean(data?.by_provider?.cursor?.session_count);
  const antigravityInMix = Boolean(data?.by_provider?.antigravity?.session_count);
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
                  const barMetric = row.tokens > 0 ? row.tokens : row.session_count;
                  const pct = Math.max(4, (barMetric / maxProv) * 100);
                  const tokenLabel =
                    row.tokens === 0 && noLocalTokens.has(row.provider)
                      ? `无 token 记录 · ${row.session_count.toLocaleString()} 会话`
                      : row.tokens === 0 && row.session_count > 0
                        ? `${row.session_count.toLocaleString()} 会话`
                        : formatTokens(row.tokens);
                  const tipLines = [
                    row.provider,
                    `Token ${formatTokens(row.tokens)}`,
                    `会话 ${row.session_count.toLocaleString()}`,
                    `估算 ${formatUsd(row.cost_usd)}`,
                  ];
                  return (
                    <div
                      key={row.provider}
                      className="bar-row bar-row-hover"
                      onMouseEnter={(e) =>
                        chartTip.show(e.clientX, e.clientY, tipLines)
                      }
                      onMouseMove={(e) => chartTip.move(e.clientX, e.clientY)}
                      onMouseLeave={chartTip.hide}
                    >
                      <span className="bar-label provider-label">
                        <ProviderGlyph provider={row.provider} size={12} />
                        {row.provider}
                      </span>
                      <span className="bar-track">
                        <span
                          className="bar-fill"
                          style={{
                            width: `${barMetric > 0 ? pct : 4}%`,
                          }}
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
                const tokens = bucketTokenTotal(b);
                const metric = modelBarMetric(b);
                const pct = Math.max(4, (metric / maxBar) * 100);
                const valueLabel =
                  tokens > 0
                    ? formatTokens(tokens)
                    : b.session_count > 0
                      ? `${b.session_count} 会话`
                      : formatTokens(0);
                const tipLines = [
                  b.key,
                  `Token ${formatTokens(tokens)}`,
                  `会话 ${b.session_count}`,
                  `估算 ${formatUsd(b.estimated_cost_usd)}`,
                ];
                return (
                  <div
                    key={b.key}
                    className="bar-row bar-row-hover"
                    onMouseEnter={(e) =>
                      chartTip.show(e.clientX, e.clientY, tipLines)
                    }
                    onMouseMove={(e) => chartTip.move(e.clientX, e.clientY)}
                    onMouseLeave={chartTip.hide}
                  >
                    <span className="bar-label">{b.key}</span>
                    <span className="bar-track">
                      <span className="bar-fill" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="bar-value">{valueLabel}</span>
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
                    const intensity =
                      level <= 0 || heatMax <= 0
                        ? 0
                        : heatMax <= 1
                          ? 2
                          : Math.min(
                              4,
                              Math.max(
                                1,
                                1 + Math.round((Math.log(level) / Math.log(heatMax)) * 3),
                              ),
                            );
                    const stat = dayStats[day];
                    const tipLines = [
                      day,
                      `会话 ${stat?.sessions ?? level}`,
                      `Token ${formatTokens(stat?.tokens)}`,
                      `估算 ${formatUsd(stat?.costUsd)}`,
                    ];
                    return (
                      <span
                        key={day}
                        className={`heat-cell l${intensity}`}
                        onMouseEnter={(e) =>
                          chartTip.show(e.clientX, e.clientY, tipLines)
                        }
                        onMouseMove={(e) => chartTip.move(e.clientX, e.clientY)}
                        onMouseLeave={chartTip.hide}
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
              {antigravityInMix ? (
                <div className="quota-card quota-card-note">
                  <span className="quota-provider">
                    <ProviderGlyph provider="antigravity" size={14} /> Antigravity
                  </span>
                  <p className="muted quota-note">
                    本地 <code>~/.gemini/antigravity*</code> 未索引套餐或剩余额度，仅有会话 brain
                    与状态文件；此处用量来自会话索引统计。
                  </p>
                </div>
              ) : null}
            </div>
            <p className="muted quota-hint">
              Cursor 剩余账单额度默认不在本地库；此处仅展示本机可读套餐类型。精确用量需用户另行授权远程
              API。
            </p>
          </section>
          <ChartTooltipPortal tip={chartTip.tip} />
        </>
      )}
    </div>
  );
}

function modelBarMetric(b: UsageBucket): number {
  const tokens = bucketTokenTotal(b);
  return tokens > 0 ? tokens : b.session_count;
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
  const pct = quotaUsedPctFromSnapshot(snapshot);
  const missingNote =
    snapshot.provider === "codex" ? codexQuotaMissingPctNote(snapshot.raw_json) : undefined;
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
        <>
          <div className="quota-foot muted">已用 —</div>
          {missingNote ? <p className="muted quota-note">{missingNote}</p> : null}
        </>
      )}
    </div>
  );
}