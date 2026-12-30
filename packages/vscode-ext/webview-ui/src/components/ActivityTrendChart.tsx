import { type MouseEvent, useMemo, useState } from "react";

import type { UsageDashboardPayload } from "../types.js";
import {
  dayStatsFromDashboard,
  type DayStat,
} from "../lib/dashboard-day-stats.js";
import {
  buildTrendSeries,
  formatAxisDate,
  formatAxisValue,
  maxXAxisTicks,
  nearestPointIndex,
  pickXAxisTickIndices,
  yAxisTickValues,
} from "../lib/activity-trend-chart-utils.js";
import { formatTokens, formatUsd } from "../lib/format.js";
import { t } from "../lib/i18n.js";
import { ChartTooltipPortal, useChartTooltip } from "./ChartTooltip.js";

const VB_W = 400;
const VB_H = 96;
const PLOT_LEFT = 38;
const PLOT_RIGHT = VB_W - 22;
const PLOT_TOP = 10;
const PLOT_BOTTOM = 72;

export function ActivityTrendChart({ data }: { data: UsageDashboardPayload | null }) {
  const dayStats = useMemo(() => dayStatsFromDashboard(data), [data]);
  const series = useMemo(
    () => buildTrendSeries(data?.activity_by_day ?? {}, dayStats, data?.timeframe),
    [data?.activity_by_day, data?.timeframe, dayStats],
  );
  const { tip, show, move, hide } = useChartTooltip();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (series.length < 2) {
    return <p className="muted chart-empty">{t("chart.noTrendData")}</p>;
  }

  const plotW = PLOT_RIGHT - PLOT_LEFT;
  const plotH = PLOT_BOTTOM - PLOT_TOP;
  const maxV = Math.max(1, ...series.map((p) => p.v));
  const maxI = series.length - 1;

  const points = series.map((p, i) => {
    const x = PLOT_LEFT + (i / maxI) * plotW;
    const y = PLOT_BOTTOM - (p.v / maxV) * plotH;
    return { ...p, x, y };
  });

  const line = points.map((p) => `${p.x},${p.y}`).join(" ");
  const area = `${PLOT_LEFT},${PLOT_BOTTOM} ${line} ${PLOT_RIGHT},${PLOT_BOTTOM}`;

  const yTicks = yAxisTickValues(maxV);
  const xTickIdx = pickXAxisTickIndices(
    series.length,
    maxXAxisTicks(data?.timeframe, series.length),
  );

  const tooltipLines = (day: string, stat: DayStat | undefined, sessions: number) => [
    day,
    t("chart.tooltipSessions", { n: stat?.sessions ?? sessions }),
    `Token ${formatTokens(stat?.tokens)}`,
    t("chart.tooltipEst", { v: formatUsd(stat?.costUsd) }),
  ];

  const onPlotMove = (e: MouseEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - box.left;
    const idx = nearestPointIndex(localX, 0, box.width, points.length);
    setHoverIdx(idx);
    const p = points[idx]!;
    show(e.clientX, e.clientY, tooltipLines(p.d, dayStats[p.d], p.v));
    move(e.clientX, e.clientY);
  };

  const onPlotLeave = () => {
    setHoverIdx(null);
    hide();
  };

  const hoverPoint = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="trend-chart-wrap">
      <svg
        className="trend-chart"
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={t("chart.ariaTrend")}
      >
        <defs>
          <linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--sh-accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--sh-accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((tv) => {
          const y = PLOT_BOTTOM - (tv / maxV) * plotH;
          return (
            <g key={tv}>
              <line
                x1={PLOT_LEFT}
                x2={PLOT_RIGHT}
                y1={y}
                y2={y}
                className="trend-chart-grid"
              />
              <text
                x={PLOT_LEFT - 4}
                y={y + 3}
                textAnchor="end"
                className="trend-chart-axis"
              >
                {formatAxisValue(tv)}
              </text>
            </g>
          );
        })}

        <polygon points={area} fill="url(#trendFill)" />
        <polyline
          fill="none"
          stroke="var(--sh-accent)"
          strokeWidth="1.75"
          points={line}
        />

        {hoverPoint ? (
          <>
            <line
              x1={hoverPoint.x}
              x2={hoverPoint.x}
              y1={PLOT_TOP}
              y2={PLOT_BOTTOM}
              className="trend-hover-line"
            />
            <circle
              cx={hoverPoint.x}
              cy={hoverPoint.y}
              r={7}
              className="trend-hover-halo"
            />
            <circle
              cx={hoverPoint.x}
              cy={hoverPoint.y}
              r={3.25}
              fill="var(--sh-accent)"
              stroke="var(--vscode-editor-background, #1e1e1e)"
              strokeWidth="1.5"
            />
          </>
        ) : null}

        {xTickIdx.map((idx) => {
          const p = points[idx]!;
          return (
            <text
              key={p.d}
              x={p.x}
              y={VB_H - 4}
              textAnchor="middle"
              className="trend-chart-axis trend-chart-axis-x"
            >
              {formatAxisDate(p.d)}
            </text>
          );
        })}

        <rect
          x={PLOT_LEFT}
          y={PLOT_TOP}
          width={plotW}
          height={plotH}
          fill="transparent"
          className="trend-plot-hit"
          onMouseMove={onPlotMove}
          onMouseLeave={onPlotLeave}
        />
      </svg>
      <ChartTooltipPortal tip={tip} />
    </div>
  );
}