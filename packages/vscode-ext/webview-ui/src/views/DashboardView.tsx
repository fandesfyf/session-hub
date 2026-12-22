import { useMemo } from "react";
import type { BridgeSend } from "../app-state.js";
import { formatTokens, formatUsd } from "../lib/format.js";
import type { ProviderId, UsageDashboardPayload } from "../types.js";

export function DashboardView({
  data,
  send,
  onRefresh,
}: {
  data: UsageDashboardPayload | null;
  send: BridgeSend;
  onRefresh: () => void;
}) {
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
    return [...data.buckets].sort(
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

  return (
    <div className="dashboard-view">
      <div className="dashboard-toolbar">
        <button type="button" className="btn" onClick={onRefresh}>
          刷新
        </button>
        <button type="button" className="btn" onClick={() => send({ type: "usage/fetch" })}>
          拉取用量
        </button>
      </div>

      {!data ? (
        <p className="muted">等待宿主推送 usage/dashboard…</p>
      ) : (
        <>
          <div className="stat-cards">
            <StatCard label="会话数" value={String(totals?.session_count ?? "—")} />
            <StatCard label="总 Token" value={formatTokens(totals?.total_tokens)} />
            <StatCard label="估算费用" value={formatUsd(totals?.estimated_cost_usd)} />
          </div>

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
            <h2>Codex 额度</h2>
            <div className="quota-cards">
              {(data.quota_snapshots ?? [])
                .filter((q) => q.provider === "codex")
                .map((q) => (
                  <QuotaCard key={q.recorded_at} snapshot={q} />
                ))}
              {(data.quota_snapshots ?? []).filter((q) => q.provider === "codex").length ===
              0 ? (
                <p className="muted">无 Codex rate_limits 快照</p>
              ) : null}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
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
  const pct = snapshot.used_pct ?? 0;
  return (
    <div className="quota-card">
      <div className="quota-head">
        <strong>{snapshot.provider}</strong>
        <span className="muted">{new Date(snapshot.recorded_at).toLocaleString()}</span>
      </div>
      <div className="quota-bar">
        <div className="quota-fill" style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <div className="quota-foot">
        已用 {pct}% {snapshot.resets_at ? `· 重置 ${new Date(snapshot.resets_at).toLocaleString()}` : ""}
      </div>
    </div>
  );
}