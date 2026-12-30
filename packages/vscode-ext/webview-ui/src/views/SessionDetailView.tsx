import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import {
  IconCopy,
  IconEdit,
  IconOpenPanel,
  IconPin,
  IconScrollDown,
} from "../components/icons.js";
import { splitAssistantThinking } from "../lib/assistant-display.js";
import { buildChatItems, workSummaryLabel } from "../lib/turn-display.js";
import { Markdown } from "../lib/markdown.js";
import {
  aggregateFileChanges,
  fileChangeStatusLabel,
  shortenFilePath,
} from "../lib/aggregate-file-changes.js";
import {
  buildSparklinePolyline,
  formatSessionDetailMetaLine,
  sessionContextUsage,
  sessionCumulativeUsageLabel,
  sessionDetailMetaTooltip,
  turnTokenSparklineSeries,
} from "../lib/session-detail-meta.js";
import { formatWallTime, formatWallTimeLabel } from "../lib/session-meta.js";
import type { FileChangeSummary, SessionDetailMeta, SessionId, SessionTurn } from "../types.js";
import { t } from "../lib/i18n.js";
type SortOrder = "old" | "new";
type ContentView = "rendered" | "raw";

export function SessionDetailView({
  sessionId,
  title,
  turns,
  meta,
  truncated,
  pendingTurn,
  loading,
  send,
  onToast,
  onBack,
  onOpenPanel,
  embedded,
  changeFiles,
  onViewDiff,
}: {
  sessionId: SessionId | null;
  title: string;
  turns: SessionTurn[];
  meta?: SessionDetailMeta | null;
  truncated?: boolean;
  pendingTurn?: number;
  loading?: boolean;
  send: BridgeSend;
  onToast: (msg: string) => void;
  onBack?: () => void;
  onOpenPanel?: () => void;
  embedded?: boolean;
  changeFiles?: FileChangeSummary[];
  onViewDiff?: (filePath?: string) => void;
}) {
  const [sortOrder, setSortOrder] = useState<SortOrder>("old");
  const [contentView, setContentView] = useState<ContentView>("rendered");
  const [msgQuery, setMsgQuery] = useState("");
  const [matchCount, setMatchCount] = useState(0);
  const [matchIndex, setMatchIndex] = useState(0);
  const matchElsRef = useRef<HTMLElement[]>([]);
  const [toolOpen, setToolOpen] = useState<Record<number, boolean>>({});
  const files = changeFiles ?? [];
  const [changesFooterOpen, setChangesFooterOpen] = useState(false);
  const [contextBarDismissed, setContextBarDismissed] = useState(false);
  const [scrollFab, setScrollFab] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const totalTurns = meta?.totalTurns ?? turns.length;

  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    setContextBarDismissed(false);
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    sendRef.current({
      type: "changes/load",
      requestId: nextRequestId(),
      sessionId,
      format: "summary",
    });
  }, [sessionId]);

  useEffect(() => {
    if (pendingTurn !== undefined && chatRef.current) {
      const el = document.getElementById(`turn-block-${pendingTurn}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [pendingTurn, turns]);

  const orderedTurns = useMemo(() => {
    const list = [...turns];
    if (sortOrder === "new") list.reverse();
    return list;
  }, [turns, sortOrder]);

  const filteredTurns = useMemo(() => {
    const q = msgQuery.trim().toLowerCase();
    if (!q) return orderedTurns;
    return orderedTurns.filter((t) => {
      const blob = `${t.user_text ?? ""}\n${t.assistant_text ?? ""}`.toLowerCase();
      return blob.includes(q);
    });
  }, [orderedTurns, msgQuery]);

  // DOM-based highlight works across rendered Markdown, code blocks, and raw text.
  useEffect(() => {
    const root = chatRef.current;
    if (!root) return;
    // Unwrap prior marks first.
    const oldMarks = root.querySelectorAll("mark.detail-search-hit");
    for (const m of oldMarks) {
      const parent = m.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(m.textContent ?? ""), m);
      parent.normalize();
    }
    matchElsRef.current = [];
    const rawQ = msgQuery.trim();
    if (!rawQ) {
      setMatchCount(0);
      setMatchIndex(0);
      return;
    }
    const qLower = rawQ.toLowerCase();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const hits: Array<{ node: Text; ranges: Array<[number, number]> }> = [];
    let current: Node | null;
    while ((current = walker.nextNode())) {
      const textNode = current as Text;
      const val = textNode.nodeValue ?? "";
      if (!val) continue;
      const lower = val.toLowerCase();
      const ranges: Array<[number, number]> = [];
      let pos = 0;
      while (pos <= lower.length - qLower.length) {
        const idx = lower.indexOf(qLower, pos);
        if (idx === -1) break;
        ranges.push([idx, idx + qLower.length]);
        pos = idx + qLower.length;
      }
      if (ranges.length > 0) {
        hits.push({ node: textNode, ranges });
      }
    }
    const created: HTMLElement[] = [];
    for (const { node, ranges } of hits) {
      const val = node.nodeValue ?? "";
      const frag = document.createDocumentFragment();
      let cursor = 0;
      for (const [start, end] of ranges) {
        if (start > cursor) {
          frag.appendChild(document.createTextNode(val.slice(cursor, start)));
        }
        const mark = document.createElement("mark");
        mark.className = "detail-search-hit";
        mark.textContent = val.slice(start, end);
        frag.appendChild(mark);
        created.push(mark);
        cursor = end;
      }
      if (cursor < val.length) {
        frag.appendChild(document.createTextNode(val.slice(cursor)));
      }
      node.parentNode?.replaceChild(frag, node);
    }
    matchElsRef.current = created;
    setMatchCount(created.length);
    setMatchIndex(0);
  }, [msgQuery, filteredTurns, contentView, sortOrder]);

  useEffect(() => {
    const els = matchElsRef.current;
    if (els.length === 0) return;
    const safeIdx = ((matchIndex % els.length) + els.length) % els.length;
    for (let i = 0; i < els.length; i += 1) {
      els[i]!.classList.toggle("active", i === safeIdx);
    }
    const target = els[safeIdx];
    if (!target) return;
    let p: HTMLElement | null = target.parentElement;
    while (p && p !== chatRef.current) {
      if (p.tagName === "DETAILS" && !(p as HTMLDetailsElement).open) {
        (p as HTMLDetailsElement).open = true;
      }
      p = p.parentElement;
    }
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [matchIndex, matchCount]);

  const jumpMatch = (delta: number) => {
    if (matchCount <= 0) return;
    setMatchIndex((i) => (i + delta + matchCount) % matchCount);
  };

  const aggregatedFiles = useMemo(() => aggregateFileChanges(files), [files]);

  const changeStats = useMemo(() => {
    let additions = 0;
    let deletions = 0;
    for (const f of aggregatedFiles) {
      additions += f.additions;
      deletions += f.deletions;
    }
    return { count: aggregatedFiles.length, additions, deletions };
  }, [aggregatedFiles]);

  const hasChangesFooter = aggregatedFiles.length > 0;

  const sparklinePoints = useMemo(() => {
    const series = turnTokenSparklineSeries(turns);
    return buildSparklinePolyline(series);
  }, [turns]);

  const onChatScroll = useCallback(() => {
    const el = chatRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setScrollFab(!nearBottom);
  }, []);

  const scrollToEnd = () => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(t("toast.copied"));
    } catch {
      onToast(t("toast.copyFailed"));
    }
  };

  if (!sessionId) {
    return (
      <div className="view-empty">
        <p>{t("detail.openFromList")}</p>
      </div>
    );
  }

  const startLabel = formatWallTime(meta?.startTime ?? turns[0]?.timestamp);
  const messageCount = meta?.messageCount ?? totalTurns;
  const metaLine = formatSessionDetailMetaLine({
    sessionId,
    meta,
    messageCount,
    filesChanged: changeStats.count > 0 ? changeStats.count : meta?.filesChanged,
  });
  const metaTooltip = sessionDetailMetaTooltip({
    sessionId,
    meta,
    messageCount,
    filesChanged: changeStats.count > 0 ? changeStats.count : meta?.filesChanged,
  });
  const contextUsage = sessionContextUsage(meta);
  const cumulativeLabel = sessionCumulativeUsageLabel(meta, totalTurns);
  const showContextBar =
    !contextBarDismissed && (contextUsage !== null || cumulativeLabel !== null);

  return (
    <div
      className={`history-view view-page ${embedded ? "embedded" : ""} ${hasChangesFooter || showContextBar ? "has-sticky-footer" : ""} ${hasChangesFooter ? "has-changes-footer" : ""}`}
    >
      <header className="history-header">
        <div className="history-row1">
          {onBack ? (
            <button type="button" className="pill-tab active back-pill" onClick={onBack}>
              {t("detail.back")}
            </button>
          ) : null}
          <h1 className="history-title" title={title}>
            {title}
          </h1>
          <span className="history-row-actions">
            {onOpenPanel ? (
              <button
                type="button"
                className="icon-tab"
                title={t("detail.openInPanel")}
                onClick={onOpenPanel}
              >
                <IconOpenPanel size={14} />
              </button>
            ) : null}
            <button
              type="button"
              className="icon-tab"
              title={t("detail.rename")}
              disabled={!sessionId}
              onClick={() => {
                if (!sessionId) return;
                send({
                  type: "host/rename",
                  requestId: nextRequestId(),
                  sessionId,
                  title,
                });
              }}
            >
              <IconEdit size={14} />
            </button>
            <button
              type="button"
              className="icon-tab"
              title={t("detail.pin")}
              onClick={() =>
                send({
                  type: "meta",
                  requestId: nextRequestId(),
                  sessionId,
                  action: "pin",
                })
              }
            >
              <IconPin size={14} />
            </button>
          </span>
        </div>

        <div className="history-row2">
          <span className="history-time tabular">{startLabel}</span>
          <span className="history-capsules">
            <button
              type="button"
              className="capsule-btn"
              title={t("detail.exportTip")}
              onClick={() => {
                send({ type: "host/export", requestId: nextRequestId(), sessionId });
                onToast(t("toast.exportRequested"));
              }}
            >
              {t("detail.export")}
            </button>
            <button
              type="button"
              className="capsule-btn"
              title={t("detail.resumeTip")}
              onClick={() => {
                send({
                  type: "host/resume",
                  requestId: nextRequestId(),
                  sessionId,
                  cwd: meta?.cwd,
                });
                onToast(t("toast.resumeRequested"));
              }}
            >
              {t("detail.resume")}
            </button>
            <button
              type="button"
              className="capsule-btn"
              title={t("detail.copyResumeTip")}
              onClick={() => {
                send({
                  type: "host/resume",
                  requestId: nextRequestId(),
                  sessionId,
                  copyOnly: true,
                  cwd: meta?.cwd,
                });
                onToast(t("toast.copyResumeRequested"));
              }}
            >
              {t("detail.copyResume")}
            </button>
          </span>
        </div>

        <div className="history-row3">
          <span className="history-meta muted tabular" title={metaTooltip}>
            {metaLine}
            {truncated ? t("detail.truncatedSuffix") : ""}
          </span>
          <span className="detail-view-toggles">
            <span className="sort-capsule" title={t("detail.viewRenderedTip")}>
              <button
                type="button"
                className={contentView === "rendered" ? "on" : ""}
                onClick={() => setContentView("rendered")}
              >
                {t("detail.viewRendered")}
              </button>
              <span className="sep">|</span>
              <button
                type="button"
                className={contentView === "raw" ? "on" : ""}
                title={t("detail.viewRawTip")}
                onClick={() => setContentView("raw")}
              >
                {t("detail.viewRaw")}
              </button>
            </span>
            <span className="sort-capsule">
              <button
                type="button"
                className={sortOrder === "old" ? "on" : ""}
                onClick={() => setSortOrder("old")}
              >
                {t("detail.diffOld")}
              </button>
              <span className="sep">|</span>
              <button
                type="button"
                className={sortOrder === "new" ? "on" : ""}
                onClick={() => setSortOrder("new")}
              >
                {t("detail.diffNew")}
              </button>
            </span>
          </span>
        </div>
      </header>

      <div className="history-filters history-filters--search-only">
        <input
          className="history-search"
          value={msgQuery}
          onChange={(e) => setMsgQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matchCount > 0) {
              e.preventDefault();
              jumpMatch(e.shiftKey ? -1 : 1);
            }
          }}
          placeholder={t("detail.searchMessagesPlaceholder")}
        />
        {msgQuery.trim() ? (
          <div className="history-search-nav">
            <span className="history-search-count tabular">
              {matchCount > 0 ? `${matchIndex + 1} / ${matchCount}` : "0 / 0"}
            </span>
            <button
              type="button"
              className="history-search-btn"
              title={t("detail.prevMatch")}
              disabled={matchCount === 0}
              onClick={() => jumpMatch(-1)}
            >
              ↑
            </button>
            <button
              type="button"
              className="history-search-btn"
              title={t("detail.nextMatch")}
              disabled={matchCount === 0}
              onClick={() => jumpMatch(1)}
            >
              ↓
            </button>
          </div>
        ) : null}
      </div>

      {loading && filteredTurns.length === 0 ? (
        <p className="muted history-loading">{t("detail.loadingHistory")}</p>
      ) : null}

      <div className="chat-thread" ref={chatRef} onScroll={onChatScroll}>
        {buildChatItems(filteredTurns).map((item, idx) =>
          item.kind === "work" ? (
            <WorkSummaryFold
              key={`work-${item.turns[0]?.turn_index ?? idx}`}
              turns={item.turns}
              toolOpen={toolOpen}
              contentView={contentView}
              onToggleTools={(turnIndex) =>
                setToolOpen((o) => ({ ...o, [turnIndex]: !o[turnIndex] }))
              }
            />
          ) : (
            <TurnBlock
              key={item.turn.turn_index}
              turn={item.turn}
              toolOpen={toolOpen[item.turn.turn_index] ?? false}
              contentView={contentView}
              onToggleTools={() =>
                setToolOpen((o) => ({
                  ...o,
                  [item.turn.turn_index]: !o[item.turn.turn_index],
                }))
              }
              onCopy={copyText}
              showFoot
            />
          ),
        )}
        <div ref={bottomRef} />
      </div>

      {scrollFab ? (
        <button
          type="button"
          className="scroll-fab"
          title={t("detail.scrollEnd")}
          onClick={scrollToEnd}
        >
          <IconScrollDown size={16} />
        </button>
      ) : null}

      {showContextBar || hasChangesFooter ? (
        <footer className="session-sticky-footers">
          {showContextBar ? (
            <div className="session-context-usage-bar">
              <div className="session-context-usage-main">
                {sparklinePoints ? (
                  <svg
                    className="session-usage-sparkline"
                    viewBox="0 0 56 18"
                    aria-hidden
                  >
                    <polyline
                      fill="none"
                      stroke="var(--sh-accent)"
                      strokeWidth="1.5"
                      points={sparklinePoints}
                    />
                  </svg>
                ) : contextUsage ? (
                  <div className="session-context-progress" aria-hidden>
                    <div
                      className="session-context-progress-fill"
                      style={{ width: `${contextUsage.pct}%` }}
                    />
                  </div>
                ) : null}
                <span className="session-context-usage-text tabular">
                  {cumulativeLabel}
                </span>
              </div>
              <button
                type="button"
                className="session-context-dismiss"
                title={t("detail.collapse")}
                aria-label={t("detail.collapseContextAria")}
                onClick={() => setContextBarDismissed(true)}
              >
                ×
              </button>
            </div>
          ) : null}
          {hasChangesFooter ? (
            <div className="session-changes-footer">
              <div className="session-changes-bar">
                <button
                  type="button"
                  className="session-changes-summary"
                  aria-expanded={changesFooterOpen}
                  onClick={() => setChangesFooterOpen((v) => !v)}
                >
                  <span className="tabular session-changes-stats">
                    {t("detail.filesChanged", { count: changeStats.count })}{" "}
                    <span className="add-stat">+{changeStats.additions.toLocaleString()}</span>{" "}
                    <span className="del-stat">−{changeStats.deletions.toLocaleString()}</span>
                  </span>
                </button>
                <span className="session-changes-actions">
                  {onViewDiff ? (
                    <button
                      type="button"
                      className="btn primary session-changes-diff-btn"
                      onClick={() => onViewDiff()}
                    >
                      {t("detail.reviewChanges")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="session-changes-expand"
                    aria-expanded={changesFooterOpen}
                    title={
                      changesFooterOpen
                        ? t("detail.collapseFiles")
                        : t("detail.expandFiles")
                    }
                    onClick={() => setChangesFooterOpen((v) => !v)}
                  >
                    {changesFooterOpen ? "▾" : "▴"}
                  </button>
                </span>
              </div>
              {changesFooterOpen ? (
                <ul className="session-changes-list">
                  {aggregatedFiles.map((f) => {
                    const status = fileChangeStatusLabel(f.operation);
                    return (
                      <li key={f.file_path}>
                        <button
                          type="button"
                          className="session-changes-file"
                          title={f.file_path}
                          onClick={() => onViewDiff?.(f.file_path)}
                        >
                          <span className="session-changes-path">
                            {shortenFilePath(f.file_path)}
                          </span>
                          <span className="tabular session-changes-deltas">
                            {f.additions > 0 ? (
                              <span className="add-stat">+{f.additions}</span>
                            ) : null}
                            {f.deletions > 0 ? (
                              <span className="del-stat">−{f.deletions}</span>
                            ) : null}
                          </span>
                          <span
                            className={`session-changes-status status-${status.toLowerCase()}`}
                          >
                            {status}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          ) : null}
        </footer>
      ) : null}
    </div>
  );
}

function RawText({ text }: { text: string }) {
  return <pre className="raw-message-text">{text}</pre>;
}

function WorkSummaryFold({
  turns,
  toolOpen,
  contentView,
  onToggleTools,
}: {
  turns: SessionTurn[];
  toolOpen: Record<number, boolean>;
  contentView: ContentView;
  onToggleTools: (turnIndex: number) => void;
}) {
  const label = workSummaryLabel(turns);
  return (
    <details className="work-summary-fold">
      <summary>{label}</summary>
      <div className="work-summary-steps">
        {turns.map((turn, step) => (
          <div key={turn.turn_index} className="work-summary-step">
            <span className="work-step-label muted tabular">
              {t("detail.stepLabel", { n: step + 1 })}
              {turn.timestamp ? ` · ${formatWallTime(turn.timestamp)}` : ""}
            </span>
            <IntermediateStepBody
              turn={turn}
              toolOpen={toolOpen[turn.turn_index] ?? false}
              contentView={contentView}
              onToggleTools={() => onToggleTools(turn.turn_index)}
            />
          </div>
        ))}
      </div>
    </details>
  );
}

function IntermediateStepBody({
  turn,
  toolOpen,
  contentView,
  onToggleTools,
}: {
  turn: SessionTurn;
  toolOpen: boolean;
  contentView: ContentView;
  onToggleTools: () => void;
}) {
  const tools = turn.tool_summaries ?? [];
  const ast = turn.assistant_text ?? "";
  const { thinking } = splitAssistantThinking(ast);

  return (
    <>
      {tools.length > 0 ? (
        <button type="button" className="tool-inline-fold" onClick={onToggleTools}>
          {t("detail.ranCommands", { n: tools.length })} {toolOpen ? "∨" : ">"}
        </button>
      ) : null}
      {toolOpen && tools.length > 0 ? (
        <ul className="tool-inline-list">
          {tools.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      ) : null}
      {contentView === "raw" && ast.trim() ? (
        <div className="work-step-thinking">
          <RawText text={ast} />
        </div>
      ) : null}
      {contentView === "rendered" && thinking ? (
        <div className="work-step-thinking">
          <Markdown source={thinking} />
        </div>
      ) : null}
      {contentView === "rendered" && !thinking && !tools.length && ast.trim() ? (
        <div className="work-step-thinking muted">
          <Markdown source={ast} />
        </div>
      ) : null}
    </>
  );
}

function TurnBlock({
  turn,
  toolOpen,
  contentView,
  onToggleTools,
  onCopy,
  showFoot = true,
}: {
  turn: SessionTurn;
  toolOpen: boolean;
  contentView: ContentView;
  onToggleTools: () => void;
  onCopy: (t: string) => void;
  showFoot?: boolean;
}) {
  const userTs = formatWallTimeLabel(turn.timestamp);
  const footTs = formatWallTimeLabel(turn.timestamp);
  const footModel = turn.model?.trim();
  const tools = turn.tool_summaries ?? [];

  return (
    <article className="turn-block" id={`turn-block-${turn.turn_index}`}>
      {turn.user_text ? (
        <div className="bubble user-bubble">
          <div className="bubble-body">
            {contentView === "raw" ? (
              <RawText text={turn.user_text} />
            ) : (
              <Markdown source={turn.user_text} />
            )}
          </div>
          {userTs ? <div className="bubble-meta tabular">{userTs}</div> : null}
        </div>
      ) : null}

      {tools.length > 0 ? (
        <button type="button" className="tool-inline-fold" onClick={onToggleTools}>
          {t("detail.ranCommands", { n: tools.length })} {toolOpen ? "∨" : ">"}
        </button>
      ) : null}
      {toolOpen && tools.length > 0 ? (
        <ul className="tool-inline-list">
          {tools.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      ) : null}

      {turn.assistant_text ? (
        <div className="assistant-block">
          <div className="assistant-body">
            {contentView === "raw" ? (
              <RawText text={turn.assistant_text} />
            ) : (
              (() => {
                const { thinking, body } = splitAssistantThinking(turn.assistant_text);
                return (
                  <>
                    {thinking ? (
                      <details className="agy-thinking-fold work-summary-fold">
                        <summary>{t("turn.thinkingFold")}</summary>
                        <Markdown source={thinking} />
                      </details>
                    ) : null}
                    {body.trim() ? <Markdown source={body} /> : null}
                  </>
                );
              })()
            )}
          </div>
          {showFoot ? (
            <div className="assistant-foot">
              {footTs || footModel ? (
                <span className="tabular">
                  {[footTs, footModel].filter(Boolean).join(" · ")}
                </span>
              ) : null}
              <button
                type="button"
                className="copy-msg-btn"
                title={t("detail.copyReply")}
                onClick={() => onCopy(turn.assistant_text ?? "")}
              >
                <IconCopy size={12} />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

    </article>
  );
}