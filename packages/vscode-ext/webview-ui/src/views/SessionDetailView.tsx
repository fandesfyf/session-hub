import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { ContextCurve } from "../components/ContextCurve.js";
import { Markdown } from "../lib/markdown.js";
import { formatDate, formatTokens } from "../lib/format.js";
import type { SessionDetailPayload, SessionId, SessionTurn } from "../types.js";

export function SessionDetailView({
  sessionId,
  title,
  turns,
  truncated,
  pendingTurn,
  send,
  onToast,
}: {
  sessionId: SessionId | null;
  title: string;
  turns: SessionTurn[];
  truncated?: boolean;
  pendingTurn?: number;
  send: BridgeSend;
  onToast: (msg: string) => void;
}) {
  const [openTurns, setOpenTurns] = useState<Set<number>>(() => new Set());
  const turnRefs = useRef<Map<number, HTMLElement>>(new Map());

  useEffect(() => {
    if (pendingTurn !== undefined) {
      setOpenTurns((prev) => new Set(prev).add(pendingTurn));
      requestAnimationFrame(() => {
        turnRefs.current.get(pendingTurn)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [pendingTurn, turns]);

  const payload: SessionDetailPayload | null = useMemo(
    () => (sessionId ? { session_id: sessionId, title, turns, truncated } : null),
    [sessionId, title, turns, truncated],
  );

  if (!sessionId) {
    return (
      <div className="view-empty">
        <p>从侧边栏或搜索页打开一个会话。</p>
      </div>
    );
  }

  const toggle = (idx: number) => {
    setOpenTurns((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div className="session-detail view-page">
      <div className="session-header">
        <div>
          <h1 className="session-title">{title}</h1>
          <div className="session-meta">
            <span className="badge">{sessionId}</span>
            {truncated ? <span className="badge warn">内容已截断</span> : null}
          </div>
        </div>
        <ContextCurve turns={turns} />
        <SessionActions
          onCopy={() => {
            send({ type: "host/resume", sessionId, copyOnly: true });
            onToast("已请求复制 Resume 命令（由宿主写入剪贴板）");
          }}
          onExport={() => {
            send({ type: "host/export", sessionId });
            onToast("已请求导出");
          }}
          onArchive={() => {
            send({ type: "host/archive", sessionId });
            onToast("已请求归档");
          }}
        />
      </div>

      <div className="turn-list">
        {turns.map((turn) => (
          <TurnCard
            key={turn.turn_index}
            turn={turn}
            open={openTurns.has(turn.turn_index)}
            onToggle={() => toggle(turn.turn_index)}
            ref={(el) => {
              if (el) turnRefs.current.set(turn.turn_index, el);
              else turnRefs.current.delete(turn.turn_index);
            }}
          />
        ))}
      </div>
      {payload && turns.length === 0 ? <p className="muted">暂无 Turn 数据</p> : null}
    </div>
  );
}

const TurnCard = forwardRef<
  HTMLElement,
  { turn: SessionTurn; open: boolean; onToggle: () => void }
>(function TurnCard({ turn, open, onToggle }, ref) {
  return (
    <article className="turn-card" ref={ref} id={`turn-${turn.turn_index}`}>
      <button type="button" className="turn-header" onClick={onToggle} aria-expanded={open}>
        <span className="turn-index">Turn {turn.turn_index}</span>
        <span className="turn-badges">
          {turn.model ? <span className="badge">{turn.model}</span> : null}
          {turn.input_tokens !== undefined || turn.output_tokens !== undefined ? (
            <span className="badge token">
              in {formatTokens(turn.input_tokens)} / out {formatTokens(turn.output_tokens)}
            </span>
          ) : null}
          {turn.timestamp ? <span className="badge time">{formatDate(turn.timestamp)}</span> : null}
        </span>
        <span className="chevron">{open ? "▾" : "▸"}</span>
      </button>
      {open ? (
        <div className="turn-body">
          {turn.user_text ? (
            <section className="msg user">
              <h3>用户</h3>
              <Markdown source={turn.user_text} />
            </section>
          ) : null}
          {turn.assistant_text ? (
            <section className="msg assistant">
              <h3>助手</h3>
              <Markdown source={turn.assistant_text} />
            </section>
          ) : null}
          {turn.tool_summaries && turn.tool_summaries.length > 0 ? (
            <details className="tool-fold">
              <summary>工具调用（{turn.tool_summaries.length}）</summary>
              <ul>
                {turn.tool_summaries.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
    </article>
  );
});

function SessionActions({
  onCopy,
  onExport,
  onArchive,
}: {
  onCopy: () => void;
  onExport: () => void;
  onArchive: () => void;
}) {
  return (
    <div className="session-actions">
      <button type="button" className="btn primary" onClick={onCopy}>
        复制 Resume
      </button>
      <button type="button" className="btn" onClick={onExport}>
        导出
      </button>
      <button type="button" className="btn" onClick={onArchive}>
        归档
      </button>
    </div>
  );
}