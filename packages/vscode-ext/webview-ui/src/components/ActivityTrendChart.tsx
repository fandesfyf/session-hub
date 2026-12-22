import type { UsageDashboardPayload } from "../types.js";

export function ActivityTrendChart({ data }: { data: UsageDashboardPayload | null }) {
  const series = buildSeries(data?.activity_by_day ?? {});
  if (series.length < 2) {
    return <p className="muted chart-empty">暂无足够活跃数据绘制趋势</p>;
  }

  const w = 320;
  const h = 72;
  const padX = 4;
  const padY = 6;
  const maxV = Math.max(1, ...series.map((p) => p.v));
  const maxI = series.length - 1;

  const line = series
    .map((p, i) => {
      const x = padX + (i / maxI) * (w - padX * 2);
      const y = h - padY - (p.v / maxV) * (h - padY * 2);
      return `${x},${y}`;
    })
    .join(" ");

  const area = `${padX},${h - padY} ${line} ${w - padX},${h - padY}`;

  return (
    <svg className="trend-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="活跃趋势">
      <defs>
        <linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--sh-accent)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--sh-accent)" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <polygon points={area} fill="url(#trendFill)" />
      <polyline fill="none" stroke="var(--sh-accent)" strokeWidth="1.75" points={line} />
    </svg>
  );
}

function buildSeries(map: Record<string, number>): { d: string; v: number }[] {
  const days = Object.keys(map).sort();
  const last = days.slice(-28);
  return last.map((d) => ({ d, v: map[d] ?? 0 }));
}