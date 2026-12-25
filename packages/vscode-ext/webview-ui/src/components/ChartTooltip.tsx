import { useCallback, useState } from "react";
import { createPortal } from "react-dom";

const TOOLTIP_MAX_W = 260;
const VIEW_MARGIN = 8;

export function useChartTooltip() {
  const [tip, setTip] = useState<{
    x: number;
    y: number;
    lines: string[];
  } | null>(null);

  const show = useCallback((clientX: number, clientY: number, lines: string[]) => {
    setTip({ x: clientX, y: clientY, lines });
  }, []);

  const move = useCallback((clientX: number, clientY: number) => {
    setTip((prev) => (prev ? { ...prev, x: clientX, y: clientY } : null));
  }, []);

  const hide = useCallback(() => setTip(null), []);

  return { tip, show, move, hide };
}

export function ChartTooltipPortal({
  tip,
}: {
  tip: { x: number; y: number; lines: string[] } | null;
}) {
  if (!tip) return null;

  let left = tip.x + 12;
  let top = tip.y + 12;
  const estH = 12 + tip.lines.length * 18;
  if (left + TOOLTIP_MAX_W > window.innerWidth - VIEW_MARGIN) {
    left = Math.max(VIEW_MARGIN, tip.x - TOOLTIP_MAX_W - 12);
  }
  if (top + estH > window.innerHeight - VIEW_MARGIN) {
    top = Math.max(VIEW_MARGIN, tip.y - estH - 8);
  }

  return createPortal(
    <div
      className="chart-tooltip"
      style={{ left, top, maxWidth: TOOLTIP_MAX_W }}
      role="tooltip"
    >
      {tip.lines.map((line, i) => (
        <div key={i} className="chart-tooltip-line">
          {line}
        </div>
      ))}
    </div>,
    document.body,
  );
}