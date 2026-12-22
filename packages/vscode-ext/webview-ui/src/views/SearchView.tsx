import { useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import { HighlightText } from "../lib/highlight.js";
import { formatDate } from "../lib/format.js";
import type { ProviderId, SessionAnchor, SessionId } from "../types.js";
import { PRIMARY_PROVIDER_IDS } from "../types.js";

export function SearchView({
  send,
  results,
  query,
  mode,
  hint,
  nextCursor,
  loading,
  onOpenSession,
  onSearch,
}: {
  send: BridgeSend;
  results: SessionAnchor[];
  query: string;
  mode: "quick" | "deep";
  hint?: string;
  nextCursor?: string;
  loading: boolean;
  onOpenSession: (sessionId: SessionId, turn?: number) => void;
  onSearch: (params: {
    query: string;
    mode: "quick" | "deep";
    cursor?: string;
    tool?: ProviderId;
    cwd?: string;
    append?: boolean;
  }) => void;
}) {
  const [input, setInput] = useState(query);
  const [searchMode, setSearchMode] = useState<"quick" | "deep">(mode);
  const [tool, setTool] = useState<ProviderId | "">("");
  const [cwd, setCwd] = useState("");
  const [timeframe, setTimeframe] = useState("");

  const runSearch = (cursor?: string, append = false) => {
    const q = input.trim();
    if (!q) return;
    onSearch({
      query: q,
      mode: searchMode,
      cursor,
      tool: tool || undefined,
      cwd: cwd.trim() || undefined,
      append,
    });
    send({
      type: "search",
      requestId: nextRequestId(),
      query: q,
      mode: searchMode,
      cursor,
      tool: tool || undefined,
      cwd: cwd.trim() || undefined,
    });
  };

  const filtered = timeframe
    ? filterByTimeframe(results, timeframe)
    : results;

  return (
    <div className="search-view view-page">
      <form
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          runSearch();
        }}
      >
        <input
          className="input search-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="搜索会话标题、预览、正文…"
        />
        <button type="submit" className="btn primary" disabled={loading}>
          {loading ? "搜索中…" : "搜索"}
        </button>
      </form>

      <div className="search-filters">
        <div className="segmented">
          <button
            type="button"
            className={searchMode === "quick" ? "seg active" : "seg"}
            onClick={() => setSearchMode("quick")}
          >
            Quick
          </button>
          <button
            type="button"
            className={searchMode === "deep" ? "seg active" : "seg"}
            onClick={() => setSearchMode("deep")}
          >
            Deep
          </button>
        </div>
        <select
          className="input select"
          value={tool}
          onChange={(e) => setTool(e.target.value as ProviderId | "")}
          aria-label="Provider"
        >
          <option value="">全部 Provider</option>
          {PRIMARY_PROVIDER_IDS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <input
          className="input"
          value={cwd}
          onChange={(e) => setCwd(e.target.value)}
          placeholder="cwd 筛选"
        />
        <select
          className="input select"
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value)}
          aria-label="时间范围"
          title="客户端筛选 last_modified；宿主可扩展 search 请求 timeframe"
        >
          <option value="">不限时间</option>
          <option value="24h">24 小时内</option>
          <option value="7d">7 天内</option>
          <option value="30d">30 天内</option>
        </select>
      </div>

      {hint ? <p className="hint-banner">{hint}</p> : null}

      <ul className="search-results">
        {filtered.map((s) => (
          <li key={s.session_id}>
            <button
              type="button"
              className="result-row"
              onClick={() => onOpenSession(s.session_id)}
            >
              <div className="result-title">
                <HighlightText text={s.title} query={input} />
              </div>
              <div className="result-meta">
                <span className="badge">{s.provider}</span>
                {s.model ? <span className="badge">{s.model}</span> : null}
                <span className="muted">{formatDate(s.last_modified)}</span>
              </div>
              {s.preview ? (
                <div className="result-preview">
                  <HighlightText text={s.preview} query={input} />
                </div>
              ) : null}
            </button>
          </li>
        ))}
      </ul>

      {nextCursor ? (
        <button
          type="button"
          className="btn load-more"
          disabled={loading}
          onClick={() => runSearch(nextCursor, true)}
        >
          加载更多
        </button>
      ) : null}
    </div>
  );
}

function filterByTimeframe(sessions: SessionAnchor[], tf: string): SessionAnchor[] {
  const ms = timeframeToMs(tf);
  if (!ms) return sessions;
  const cutoff = Date.now() - ms;
  return sessions.filter((s) => {
    const t = Date.parse(s.last_modified);
    return !Number.isNaN(t) && t >= cutoff;
  });
}

function timeframeToMs(tf: string): number | null {
  const m = tf.match(/^(\d+)([hd])$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  if (m[2] === "h") return n * 3_600_000;
  return n * 86_400_000;
}