import { t } from "../lib/i18n.js";
import type { SessionTurn } from "../types.js";

export function ContextCurve({ turns }: { turns: SessionTurn[] }) {
  const points = turns
    .map((t, i) => {
      const pct =
        t.context_window && t.context_used_tokens
          ? Math.min(100, (t.context_used_tokens / t.context_window) * 100)
          : t.context_used_tokens
            ? Math.min(100, (t.context_used_tokens / 128000) * 100)
            : 10 + i * 5;
      return { i, pct };
    })
    .filter((p) => Number.isFinite(p.pct));

  if (points.length === 0) return null;

  const w = 280;
  const h = 48;
  const pad = 4;
  const maxI = Math.max(1, points.length - 1);
  const coords = points
    .map((p) => {
      const x = pad + (p.i / maxI) * (w - pad * 2);
      const y = h - pad - (p.pct / 100) * (h - pad * 2);
      return `${x},${y}`;
    })
    .join(" ");

  const last = points[points.length - 1];

  return (
    <div className="context-curve">
      <ContextLabel pct={last.pct} />
      <svg viewBox={`0 0 ${w} ${h}`} className="context-svg" aria-hidden>
        <polyline fill="none" stroke="var(--sh-accent)" strokeWidth="2" points={coords} />
        {points.map((p) => {
          const x = pad + (p.i / maxI) * (w - pad * 2);
          const y = h - pad - (p.pct / 100) * (h - pad * 2);
          return <circle key={p.i} cx={x} cy={y} r="3" fill="var(--sh-accent)" />;
        })}
      </svg>
    </div>
  );
}

function ContextLabel({ pct }: { pct: number }) {
  return (
    <div className="context-bar-wrap">
      <div className="context-bar-label">{t("context.usage", { pct: pct.toFixed(0) })}</div>
      <div className="context-bar">
        <div className="context-bar-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}