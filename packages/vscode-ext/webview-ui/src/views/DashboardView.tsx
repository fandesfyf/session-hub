import { useMemo, useState } from "react";
import { ActivityTrendChart } from "../components/ActivityTrendChart.js";
import { ChartTooltipPortal, useChartTooltip } from "../components/ChartTooltip.js";
import { ProviderGlyph } from "../components/icons.js";
import type { BridgeSend } from "../app-state.js";
import { bucketTokenTotal, dayStatsFromDashboard } from "../lib/dashboard-day-stats.js";
import {
  countdownToReset,
  formatQuotaAge,
  parseQuotaDisplayMeta,
  paceMarkerPct,
  sortQuotaProviderIds,
  type QuotaDisplayMeta,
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
import { t } from "../lib/i18n.js";

export function DashboardView({
  data,
  send,
  onRefresh,
  onQuotaRefresh,
  daemonConnected = true,
  timeframe = "30d",
  onTimeframeChange,
  layoutMode = "panel",
  usageFetching = false,
}: {
  data: UsageDashboardPayload | null;
  send: BridgeSend;
  onRefresh: () => void;
  onQuotaRefresh?: () => void;
  daemonConnected?: boolean;
  timeframe?: "7d" | "30d" | "all";
  onTimeframeChange?: (tf: "7d" | "30d" | "all") => void;
  layoutMode?: WebviewLayoutMode;
  usageFetching?: boolean;
}) {
  const [reconnecting, setReconnecting] = useState(false);
  const [showRemaining, setShowRemaining] = useState(false);
  const [showAllModels, setShowAllModels] = useState(false);
  const MODEL_COLLAPSE_LIMIT = 8;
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
  const quotaByProvider = useMemo(() => {
    const map = new Map<
      ProviderId,
      NonNullable<UsageDashboardPayload["quota_snapshots"]>[number]
    >();
    for (const q of data?.quota_snapshots ?? []) {
      map.set(q.provider, q);
    }
    return map;
  }, [data?.quota_snapshots]);

  const quotaProviderOrder = useMemo(
    () =>
      sortQuotaProviderIds(PRIMARY_PROVIDER_IDS, (p) => {
        const snap = quotaByProvider.get(p);
        return snap ? { raw_json: snap.raw_json } : undefined;
      }),
    [quotaByProvider],
  );

  const tokenNote = t("dashboard.tokenNote");

  return (
    <div className="dashboard-view view-page">
      {!daemonConnected ? (
        <div className="daemon-offline-banner index-status-banner paused" role="status">
          <span className="index-status-text">
            {reconnecting ? t("dashboard.reconnecting") : t("dashboard.disconnected")}
          </span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={reconnecting}
            onClick={() => {
              setReconnecting(true);
              send({ type: "daemon/reconnect", requestId: nextRequestId() });
              window.setTimeout(() => setReconnecting(false), 8_000);
            }}
          >
            {t("dashboard.reconnect")}
          </button>
        </div>
      ) : null}
      <div className="dashboard-toolbar">
        <div className="segmented">
          {(["7d", "30d", "all"] as const).map((id) => (
            <button
              key={id}
              type="button"
              className={timeframe === id ? "seg active" : "seg"}
              onClick={() => onTimeframeChange?.(id)}
            >
              {t(`dashboard.${id}`)}
            </button>
          ))}
        </div>
        <button type="button" className="btn" onClick={onRefresh}>
          {t("dashboard.refresh")}
        </button>
        {layoutMode === "sidebar" ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              send({ type: "panel/open", requestId: nextRequestId(), view: "dashboard" })
            }
          >
            {t("dashboard.openPanel")}
          </button>
        ) : null}
      </div>

      {!data ? (
        <p className="muted">
          {usageFetching ? t("dashboard.refreshing") : t("dashboard.waiting")}
        </p>
      ) : (
        <>
          <div className="stat-cards kpi-grid">
            <StatCard label={t("dashboard.sessions")} value={String(totals?.session_count ?? "—")} />
            <StatCard
              label={t("dashboard.tokens")}
              value={formatTokens(totals?.total_tokens)}
              hint={cursorInMix ? tokenNote : undefined}
            />
            <StatCard label={t("dashboard.cost")} value={formatUsd(totals?.estimated_cost_usd)} />
            <StatCard
              label={t("dashboard.cacheHit")}
              value={cacheHitPct !== null ? `${cacheHitPct.toFixed(0)}%` : "—"}
            />
          </div>

          <section className="chart-section">
            <h2>{t("dashboard.trend")}</h2>
            <ActivityTrendChart data={data} />
          </section>

          {cursorInMix ? (
            <p className="muted dashboard-token-hint" title={tokenNote}>
              {tokenNote}
            </p>
          ) : null}

          {byProvider.length > 0 ? (
            <section className="chart-section">
              <h2>{t("dashboard.byProvider")}</h2>
              <div className="bar-chart">
                {byProvider.map((row) => {
                  const barMetric = row.tokens > 0 ? row.tokens : row.session_count;
                  const pct = Math.max(4, (barMetric / maxProv) * 100);
                  const tokenLabel =
                    row.tokens === 0 && noLocalTokens.has(row.provider)
                      ? t("dashboard.noTokenSessions", {
                          n: row.session_count.toLocaleString(),
                        })
                      : row.tokens === 0 && row.session_count > 0
                        ? t("dashboard.sessionCount", {
                            n: row.session_count.toLocaleString(),
                          })
                        : formatTokens(row.tokens);
                  const tipLines = [
                    row.provider,
                    t("dashboard.tooltipToken", { v: formatTokens(row.tokens) }),
                    t("dashboard.tooltipSessions", {
                      n: row.session_count.toLocaleString(),
                    }),
                    t("dashboard.tooltipEst", { v: formatUsd(row.cost_usd) }),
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
            <h2>{t("dashboard.byModel")}</h2>
            <div className="bar-chart">
              {(showAllModels ? byModel : byModel.slice(0, MODEL_COLLAPSE_LIMIT)).map((b) => {
                const tokens = bucketTokenTotal(b);
                const metric = modelBarMetric(b);
                const pct = Math.max(4, (metric / maxBar) * 100);
                const valueLabel =
                  tokens > 0
                    ? formatTokens(tokens)
                    : b.session_count > 0
                      ? t("dashboard.sessionCount", { n: b.session_count })
                      : formatTokens(0);
                const tipLines = [
                  b.key,
                  t("dashboard.tooltipToken", { v: formatTokens(tokens) }),
                  t("dashboard.tooltipSessions", { n: b.session_count }),
                  t("dashboard.tooltipEst", { v: formatUsd(b.estimated_cost_usd) }),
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
            {byModel.length > MODEL_COLLAPSE_LIMIT ? (
              <div style={{ marginTop: 6 }}>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setShowAllModels((v) => !v)}
                >
                  {showAllModels
                    ? t("dashboard.collapse")
                    : t("dashboard.expandAll", { n: byModel.length })}
                </button>
              </div>
            ) : null}
          </section>

          <section className="chart-section">
            <h2>{t("dashboard.heatmap")}</h2>
            <>
              {heatDays.length === 0 ? (
                <p className="muted">{t("dashboard.noHeatmapData")}</p>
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
                      t("dashboard.tooltipSessions", { n: stat?.sessions ?? level }),
                      t("dashboard.tooltipToken", { v: formatTokens(stat?.tokens) }),
                      t("dashboard.tooltipEst", { v: formatUsd(stat?.costUsd) }),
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
            <div className="quota-section-head">
              <h2>{t("dashboard.plansQuota")}</h2>
              <div className="quota-toolbar">
                <div className="segmented">
                  <button
                    type="button"
                    className={!showRemaining ? "seg active" : "seg"}
                    onClick={() => setShowRemaining(false)}
                  >
                    {t("dashboard.used")}
                  </button>
                  <button
                    type="button"
                    className={showRemaining ? "seg active" : "seg"}
                    onClick={() => setShowRemaining(true)}
                  >
                    {t("dashboard.remaining")}
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onQuotaRefresh?.()}
                >
                  {t("dashboard.refreshQuota")}
                </button>
              </div>
            </div>
            <div className="quota-cards">
              {quotaProviderOrder.map((provider) => {
                const snapshot = quotaByProvider.get(provider);
                return (
                  <ProviderQuotaCard
                    key={provider}
                    provider={provider}
                    snapshot={snapshot}
                    showRemaining={showRemaining}
                  />
                );
              })}
            </div>
            <p className="muted quota-hint">{t("dashboard.quotaHint")}</p>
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

const PROVIDER_LABELS: Partial<Record<ProviderId, string>> = {
  cursor: "Cursor",
  claude: "Claude Code",
  codex: "Codex",
  antigravity: "Antigravity",
  grok: "Grok",
};

function ProviderQuotaCard({
  provider,
  snapshot,
  showRemaining,
}: {
  provider: ProviderId;
  snapshot?: NonNullable<UsageDashboardPayload["quota_snapshots"]>[number];
  showRemaining: boolean;
}) {
  const meta: QuotaDisplayMeta = snapshot
    ? parseQuotaDisplayMeta(snapshot.raw_json)
    : { windows: [] };
  const status = meta.status ?? (snapshot ? "ok" : "not_logged_in");
  const hasWindows = meta.windows.some((w) => w.usedPct !== undefined);
  const planLine = meta.planLabel
    ? meta.planLabel
    : status === "ok" && hasWindows
      ? "—"
      : null;

  return (
    <div className="quota-card">
      <div className="quota-head">
        <span className="quota-provider">
          <ProviderGlyph provider={provider} size={14} />
          {PROVIDER_LABELS[provider] ?? provider}
        </span>
        <span className="muted tabular">
          {snapshot ? formatQuotaAge(snapshot.recorded_at) : t("dashboard.noSnapshot")}
        </span>
      </div>
      {planLine ? <div className="quota-plan">{planLine}</div> : null}
      {!snapshot || (!hasWindows && status !== "ok") ? (
        <p className="muted quota-note">
          {meta.message ?? statusMessage(status, provider)}
        </p>
      ) : (
        <>
          <div className="quota-window-list">
            {meta.windows.map((w) => (
              <QuotaWindowRow key={w.id} window={w} showRemaining={showRemaining} />
            ))}
          </div>
          {meta.message && status !== "ok" ? (
            <p className="muted quota-note">{meta.message}</p>
          ) : null}
        </>
      )}
    </div>
  );
}

function statusMessage(status: string, provider: ProviderId): string {
  const label = PROVIDER_LABELS[provider] ?? provider;
  switch (status) {
    case "not_logged_in":
      return t("quota.status.notLoggedIn", { provider: label });
    case "unsupported":
      return t("quota.status.unsupported");
    case "disabled":
      return t("quota.status.disabled");
    case "error":
      return t("quota.status.error");
    default:
      return t("quota.status.empty");
  }
}

function QuotaWindowRow({
  window: w,
  showRemaining,
}: {
  window: QuotaDisplayMeta["windows"][number];
  showRemaining: boolean;
}) {
  const used = w.usedPct;
  const remaining = w.remainingPct ?? (used !== undefined ? 100 - used : undefined);
  const display =
    showRemaining && remaining !== undefined ? remaining : used;
  const pace = paceMarkerPct(w);
  return (
    <div className="quota-window-row">
      <div className="quota-window-label">
        <span>{w.label}</span>
        {display !== undefined ? (
          <span className="tabular">{Math.round(display)}%</span>
        ) : (
          <span className="muted">—</span>
        )}
      </div>
      {display !== undefined ? (
        <div className="quota-bar">
          <div className="quota-fill" style={{ width: `${Math.min(100, display)}%` }} />
          {pace !== undefined ? (
            <span className="quota-pace" style={{ left: `${Math.min(100, pace)}%` }} />
          ) : null}
        </div>
      ) : null}
      {w.resetsAt ? (
        <div className="quota-foot muted">{countdownToReset(w.resetsAt)}</div>
      ) : null}
    </div>
  );
}