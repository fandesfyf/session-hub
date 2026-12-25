import { useMemo } from "react";

import type { UsageDashboardPayload } from "../types.js";
import {
  dayStatsFromDashboard,
  type DayStat,
} from "../lib/dashboard-day-stats.js";
import { formatTokens, formatUsd } from "../lib/format.js";
import { ChartTooltipPortal, useChartTooltip } from "./ChartTooltip.js";

export function ActivityTrendChart({ data }: { data: UsageDashboardPayload | null }) {
  const dayStats = useMemo(() => dayStatsFromDashboard(data), [data]);
  const series = buildSeries(data?.activity_by_day ?? {}, dayStats);
  const { tip, show, move, hide } = useChartTooltip();

  if (series.length < 2) {
    return <p className="muted chart-empty">暂无足够活跃数据绘制趋势</p>;
  }

  const w = 320;
  const h = 72;
  const padX = 4;
  const padY = 6;
  const maxV = Math.max(1, ...series.map((p) => p.v));
  const maxI = series.length - 1;

  const points = series.map((p, i) => {
    const x = padX + (i / maxI) * (w - padX * 2);
    const y = h - padY - (p.v / maxV) * (h - padY * 2);
    return { ...p, x, y };
  });

  const line = points.map((p) => `${p.x},${p.y}`).join(" ");
  const area = `${padX},${h - padY} ${line} ${w - padX},${h - padY}`;

  const tooltipLines = (day: string, stat: DayStat | undefined, sessions: number) => [
    day,
    `会话 ${stat?.sessions ?? sessions}`,
    `Token ${formatTokens(stat?.tokens)}`,
    `估算 ${formatUsd(stat?.costUsd)}`,
  ];

  return (
    <div className="trend-chart-wrap">
      <svg className="trend-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="活跃趋势">
        <defs>
          <linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--sh-accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--sh-accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <polygon points={area} fill="url(#trendFill)" />
        <polyline fill="none" stroke="var(--sh-accent)" strokeWidth="1.75" points={line} />
        {points.map((p) => (
          <circle
            key={p.d}
            className="trend-hit"
            cx={p.x}
            cy={p.y}
            r={6}
            fill="transparent"
            onMouseEnter={(e) =>
              show(e.clientX, e.clientY, tooltipLines(p.d, dayStats[p.d], p.v))
            }
            onMouseMove={(e) => {
              move(e.clientX, e.clientY);
            }}
            onMouseLeave={hide}
          />
        ))}
      </svg>
      <ChartTooltipPortal tip={tip} />
    </div>
  );
}

function buildSeries(
  map: Record<string, number>,
  dayStats: Record<string, DayStat>,
): { d: string; v: number }[] {
  const days = Object.keys(map).sort();
  const last = days.slice(-28);
  return last.map((d) => ({ d, v: dayStats[d]?.sessions ?? map[d] ?? 0 }));
}