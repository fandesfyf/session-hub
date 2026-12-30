import { useEffect, useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import { ProviderGlyph } from "../components/icons.js";
import { HighlightText } from "../lib/highlight.js";
import { formatDate } from "../lib/format.js";
import { t } from "../lib/i18n.js";
import { timeAgo } from "../lib/time-ago.js";
import type {
  FileTimelineEntry,
  ProviderId,
  SessionAnchor,
  SessionId,
} from "../types.js";
import { PRIMARY_PROVIDER_IDS } from "../types.js";

type SearchPageMode = "fulltext" | "file";

export function SearchView({
  onBack,
  send,
  results,
  query,
  mode,
  hint,
  nextCursor,
  loading,
  elapsedMs,
  onOpenSession,
  onSearch,
  initialPageMode = "fulltext",
  timelineEntries = [],
  timelineFileQuery = "",
  timelineLoading = false,
  onTimelineQueryStart,
}: {
  onBack?: () => void;
  send: BridgeSend;
  results: SessionAnchor[];
  query: string;
  mode: "quick" | "deep";
  hint?: string;
  nextCursor?: string;
  loading: boolean;
  elapsedMs?: number | undefined;
  onOpenSession: (sessionId: SessionId, turn?: number) => void;
  onSearch: (params: {
    query: string;
    mode: "quick" | "deep";
    cursor?: string;
    tool?: ProviderId;
    cwd?: string;
    append?: boolean;
    requestId?: string;
  }) => void;
  initialPageMode?: SearchPageMode;
  timelineEntries?: FileTimelineEntry[];
  timelineFileQuery?: string;
  timelineLoading?: boolean;
  onTimelineQueryStart?: () => void;
}) {
  const [pageMode, setPageMode] = useState<SearchPageMode>(initialPageMode);
  const [input, setInput] = useState(query);
  const [searchMode, setSearchMode] = useState<"quick" | "deep">(mode);
  const [tool, setTool] = useState<ProviderId | "">("");
  const [cwd, setCwd] = useState("");
  const [timeframe, setTimeframe] = useState("");
  const [file, setFile] = useState(timelineFileQuery || "");

  useEffect(() => {
    setPageMode(initialPageMode);
  }, [initialPageMode]);

  useEffect(() => {
    if (timelineFileQuery) {
      setFile(timelineFileQuery);
    }
  }, [timelineFileQuery]);

  const runSearch = (cursor?: string, append = false) => {
    const q = input.trim();
    if (!q) return;
    const requestId = nextRequestId();
    onSearch({
      query: q,
      mode: searchMode,
      cursor,
      tool: tool || undefined,
      cwd: cwd.trim() || undefined,
      append,
      requestId,
    });
    send({
      type: "search",
      requestId,
      query: q,
      mode: searchMode,
      cursor,
      tool: tool || undefined,
      cwd: cwd.trim() || undefined,
    });
  };

  const filtered = timeframe ? filterByTimeframe(results, timeframe) : results;

  return (
    <div className="search-view view-page">
      {onBack ? (
        <button type="button" className="view-back-link" onClick={onBack}>
          {t("search.backToList")}
        </button>
      ) : null}
      <div className="segmented search-mode-tabs">
        <button
          type="button"
          className={pageMode === "fulltext" ? "seg active" : "seg"}
          onClick={() => setPageMode("fulltext")}
        >
          {t("search.tabFulltext")}
        </button>
        <button
          type="button"
          className={pageMode === "file" ? "seg active" : "seg"}
          onClick={() => setPageMode("file")}
        >
          {t("search.tabByFile")}
        </button>
      </div>

      {pageMode === "file" ? (
        <>
          <p className="view-lead muted">{t("search.fileLead")}</p>
          <form
            className="timeline-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = file.trim();
              if (f.length < 3) return;
              onTimelineQueryStart?.();
              send({ type: "timeline/open", requestId: nextRequestId(), file: f });
            }}
          >
            <input
              className="input"
              value={file}
              onChange={(e) => setFile(e.target.value)}
              placeholder={t("search.filePlaceholder")}
            />
            <button type="submit" className="btn btn-sm primary" disabled={timelineLoading}>
              {t("search.query")}
            </button>
          </form>
          {timelineLoading ? <p className="muted">{t("search.loading")}</p> : null}
          {!timelineLoading && timelineEntries.length > 0 ? (
            <p className="muted timeline-result-meta">
              {t("search.sessionsCount", { n: timelineEntries.length.toLocaleString() })}
            </p>
          ) : null}
          <ul className="timeline-list timeline-list-scroll">
            {timelineEntries.map((e) => (
              <li key={e.session_id + e.last_modified}>
                <button
                  type="button"
                  className="timeline-row"
                  onClick={() => onOpenSession(e.session_id)}
                >
                  <ProviderGlyph provider={e.provider} size={12} />
                  <span className="timeline-title">{e.title}</span>
                  <span className="tabular muted">{t("search.times", { n: e.change_count })}</span>
                  <span className="tabular muted">{timeAgo(e.last_modified)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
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
              placeholder={t("search.inputPlaceholder")}
            />
            <button type="submit" className="btn primary" disabled={loading}>
              {loading ? t("search.searching") : t("search.searchBtn")}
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
              <option value="">{t("search.allProviders")}</option>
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
              placeholder={t("search.cwdPlaceholder")}
            />
            <select
              className="input select"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              aria-label={t("search.timeAria")}
              title={t("search.timeTitle")}
            >
              <option value="">{t("search.timeAny")}</option>
              <option value="24h">{t("search.time24h")}</option>
              <option value="7d">{t("search.time7d")}</option>
              <option value="30d">{t("search.time30d")}</option>
            </select>
          </div>

          {hint ? <p className="hint-banner">{hint}</p> : null}

          {!loading && query.trim() ? (
            <p className="muted search-result-meta">
              {t("search.resultsCount", { n: filtered.length })}
              {elapsedMs != null ? ` · ${Math.round(elapsedMs)} ms` : ""}
            </p>
          ) : null}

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
              {t("search.loadMore")}
            </button>
          ) : null}
        </>
      )}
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
  const n = parseInt(m[1]!, 10);
  if (m[2] === "h") return n * 3_600_000;
  return n * 86_400_000;
}