import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IndexStatusBanner } from "./components/IndexStatusBanner.js";
import { Nav } from "./components/Nav.js";
import { createBridge, nextRequestId, type InboundMessage } from "./bridge.js";
import type {
  AppView,
  FileChangeSummary,
  FileTimelineEntry,
  SessionAnchor,
  SessionDetailMeta,
  SessionId,
  SessionListFacets,
  SessionTurn,
  SetupStatusPayload,
  UsageDashboardPayload,
  WebviewLayoutMode,
  IndexStatusPayload,
  AgentsScanPayload,
} from "./types.js";
import { SessionDetailView } from "./views/SessionDetailView.js";
import { SearchView } from "./views/SearchView.js";
import { DiffReviewView } from "./views/DiffReviewView.js";
import { DashboardView } from "./views/DashboardView.js";
import { useSessionListPrefs } from "./lib/use-session-list-prefs.js";
import { SessionsView } from "./views/SessionsView.js";
import { SetupView } from "./views/SetupView.js";
import { AgentsView } from "./views/AgentsView.js";
import type { SessionChangesPayload } from "./types.js";
import { isFileChangeDiff } from "./types-guards.js";
import { setUiLocale, t } from "./lib/i18n.js";
import { sumSessionCost } from "./lib/sessions-grouping.js";
import { shouldApplySessionPayload } from "./lib/session-open-guard.js";
import {
  emptyUsageTimeframeCache,
  shouldShowUsageFetchLoading,
  usageDashboardApplyMode,
  type UsageTimeframeCache,
} from "./lib/usage-timeframe-cache.js";

function summariesFromChanges(payload: SessionChangesPayload | null): FileChangeSummary[] {
  if (!payload) return [];
  return payload.files.map((f) => {
    if (isFileChangeDiff(f)) {
      const { diff: _d, truncated: _t, ...rest } = f;
      return rest;
    }
    return f;
  });
}

export function App() {
  const [view, setView] = useState<AppView>("sessions");
  const [sessionsScreen, setSessionsScreen] = useState<"list" | "history">("list");
  const [layoutMode, setLayoutMode] = useState<WebviewLayoutMode>("sidebar");
  const [daemonConnected, setDaemonConnected] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [listLoading, setListLoading] = useState(false);

  // Safety guard: never leave refresh spinner stuck if a response is dropped.
  useEffect(() => {
    if (!refreshing && !listLoading) return;
    const t = setTimeout(() => {
      setRefreshing(false);
      setListLoading(false);
      setUsageFetching(false);
    }, 10_000);
    return () => clearTimeout(t);
  }, [refreshing, listLoading]);
  const [sessionListPrefs, setSessionListPrefs] = useSessionListPrefs();

  const [listSessions, setListSessions] = useState<SessionAnchor[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [listFacets, setListFacets] = useState<SessionListFacets | undefined>();
  const [currentWorkspace, setCurrentWorkspace] = useState<string | undefined>();

  const [sessionId, setSessionId] = useState<SessionId | null>(null);
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionMeta, setSessionMeta] = useState<SessionDetailMeta | null>(null);
  const [turns, setTurns] = useState<SessionTurn[]>([]);
  const [sessionTruncated, setSessionTruncated] = useState(false);
  const [jumpTurn, setJumpTurn] = useState<number | undefined>();
  const [detailLoading, setDetailLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"quick" | "deep">("quick");
  const [searchResults, setSearchResults] = useState<SessionAnchor[]>([]);
  const [searchHint, setSearchHint] = useState<string | undefined>();
  const [searchCursor, setSearchCursor] = useState<string | undefined>();
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchElapsedMs, setSearchElapsedMs] = useState<number | undefined>();

  const [changes, setChanges] = useState<SessionChangesPayload | null>(null);
  const [usage, setUsage] = useState<UsageDashboardPayload | null>(null);
  const [usageByTimeframe, setUsageByTimeframe] =
    useState<UsageTimeframeCache>(emptyUsageTimeframeCache);
  const usageByTimeframeRef = useRef(usageByTimeframe);
  usageByTimeframeRef.current = usageByTimeframe;
  const [usageFetching, setUsageFetching] = useState(false);
  const [setupStatus, setSetupStatus] = useState<SetupStatusPayload | null>(null);
  const [setupLoading, setSetupLoading] = useState(false);
  const [quotaSettings, setQuotaSettings] = useState<{
    enabled: boolean;
    cursor: boolean;
    claude: boolean;
    codex: boolean;
    antigravity: boolean;
    grok: boolean;
  } | null>(null);

  const [timelineFile, setTimelineFile] = useState("");
  const [timelineEntries, setTimelineEntries] = useState<FileTimelineEntry[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [searchPageMode, setSearchPageMode] = useState<"fulltext" | "file">("fulltext");
  const [usageTimeframe, setUsageTimeframe] = useState<"7d" | "30d" | "all">("30d");
  const [indexStatus, setIndexStatus] = useState<IndexStatusPayload | null>(null);
  const [indexPausedDismissed, setIndexPausedDismissed] = useState(false);
  const [agentsData, setAgentsData] = useState<AgentsScanPayload | null>(null);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [, setLocaleEpoch] = useState(0);

  const searchAppendRef = useRef(false);
  const overlayReturnViewRef = useRef<AppView>("sessions");
  const activeSearchRequestIdRef = useRef<string | undefined>(undefined);
  const searchStartMsRef = useRef<number | undefined>(undefined);
  const sidebarFilePreviewRequestIdRef = useRef<string | undefined>(undefined);
  const [sidebarFilePreview, setSidebarFilePreview] = useState<{
    file: string;
    entries: FileTimelineEntry[];
    loading: boolean;
  } | null>(null);
  const sidebarMessageSearchRequestIdRef = useRef<string | undefined>(undefined);
  const [sidebarMessageSearchPreview, setSidebarMessageSearchPreview] = useState<{
    query: string;
    sessions: SessionAnchor[];
    loading: boolean;
  } | null>(null);
  const listLimitRef = useRef(10_000);
  const listNextOffsetRef = useRef(0);
  const [listEverLoaded, setListEverLoaded] = useState(false);
  const listEverLoadedRef = useRef(false);
  const listRequestIdRef = useRef<string | undefined>(undefined);
  const usageTimeframeRef = useRef(usageTimeframe);
  usageTimeframeRef.current = usageTimeframe;
  const usageFetchRequestIdByTfRef = useRef<
    Partial<Record<"7d" | "30d" | "all", string>>
  >({});
  const viewRef = useRef(view);
  viewRef.current = view;
  const refreshAllRef = useRef<() => void>(() => undefined);
  const bridgeRef = useRef<ReturnType<typeof createBridge> | null>(null);
  const activeSessionIdRef = useRef<SessionId | null>(null);
  const sessionOpenRequestIdRef = useRef<string | undefined>(undefined);

  const sendQuotaRefresh = useCallback((force = true) => {
    bridgeRef.current?.send({
      type: "quota/refresh",
      requestId: nextRequestId(),
      force,
    });
  }, []);

  const sendUsageFetch = useCallback(
    (
      timeframe: "7d" | "30d" | "all" = usageTimeframeRef.current,
      opts?: { background?: boolean },
    ) => {
      const requestId = nextRequestId();
      usageFetchRequestIdByTfRef.current[timeframe] = requestId;
      const cached = usageByTimeframeRef.current[timeframe];
      const background = opts?.background === true;
      if (shouldShowUsageFetchLoading(cached, background)) {
        setUsageFetching(true);
        setRefreshing(true);
      }
      bridgeRef.current?.send({
        type: "usage/fetch",
        requestId,
        timeframe,
      });
    },
    [],
  );

  const handleMessage = useCallback((message: InboundMessage) => {
    switch (message.type) {
      case "ready":
        setDaemonConnected(message.daemonConnected);
        if (message.daemonConnected) {
          setRefreshing(false);
        }
        if (message.mode) setLayoutMode(message.mode);
        setUiLocale(message.locale);
        setLocaleEpoch((n) => n + 1);
        if (viewRef.current === "agents") {
          setAgentsLoading(true);
          bridgeRef.current?.send({
            type: "agents/scan",
            requestId: nextRequestId(),
          });
        }
        break;
      case "sessions/list":
        if (
          message.requestId &&
          listRequestIdRef.current &&
          message.requestId !== listRequestIdRef.current
        ) {
          break;
        }
        setListSessions((prev) => {
          if (message.append) {
            return [...prev, ...message.sessions];
          }
          if (message.sessions.length === 0 && prev.length > 0 && listEverLoadedRef.current) {
            return prev;
          }
          return message.sessions;
        });
        if (!message.append) {
          setTotalCount(message.totalCount ?? message.sessions.length);
          listEverLoadedRef.current = true;
          setListEverLoaded(true);
        } else if (message.sessions.length > 0) {
          setTotalCount(message.totalCount ?? message.sessions.length);
        }
        setListFacets(message.facets);
        if (message.currentWorkspace) setCurrentWorkspace(message.currentWorkspace);
        if (typeof message.nextOffset === "number") {
          listNextOffsetRef.current = message.nextOffset;
        }
        setListLoading(false);
        setRefreshing(false);
        break;
      case "session/detail": {
        if (
          !shouldApplySessionPayload({
            messageSessionId: message.sessionId,
            messageRequestId: message.requestId,
            activeSessionId: activeSessionIdRef.current,
            openRequestId: sessionOpenRequestIdRef.current,
          })
        ) {
          break;
        }
        setSessionTitle(message.title);
        setSessionTruncated(Boolean(message.truncated));
        setDetailLoading(false);
        if (message.metaJson) {
          try {
            setSessionMeta(JSON.parse(message.metaJson) as SessionDetailMeta);
          } catch {
            setSessionMeta(null);
          }
        } else {
          setSessionMeta(null);
        }
        try {
          const parsed = JSON.parse(message.turnsJson) as SessionTurn[];
          setTurns(Array.isArray(parsed) ? parsed : []);
        } catch {
          setTurns([]);
        }
        setSearchLoading(false);
        break;
      }
      case "search/results":
        if (
          message.requestId &&
          activeSearchRequestIdRef.current &&
          message.requestId !== activeSearchRequestIdRef.current
        ) {
          break;
        }
        setSearchQuery(message.query);
        setSearchMode(message.mode);
        setSearchHint(message.hint);
        setSearchCursor(message.nextCursor);
        setSearchResults((prev) =>
          searchAppendRef.current ? [...prev, ...message.sessions] : message.sessions,
        );
        searchAppendRef.current = false;
        setSearchLoading(false);
        if (searchStartMsRef.current != null) {
          setSearchElapsedMs(performance.now() - searchStartMsRef.current);
        }
        break;
      case "changes/detail":
        if (
          !shouldApplySessionPayload({
            messageSessionId: message.sessionId,
            messageRequestId: message.requestId,
            activeSessionId: activeSessionIdRef.current,
            openRequestId: sessionOpenRequestIdRef.current,
          })
        ) {
          break;
        }
        try {
          setChanges(JSON.parse(message.payloadJson) as SessionChangesPayload);
        } catch {
          setChanges(null);
        }
        break;
      case "usage/dashboard": {
        let parsed: UsageDashboardPayload | null = null;
        try {
          parsed = JSON.parse(message.payloadJson) as UsageDashboardPayload;
        } catch {
          parsed = null;
        }
        if (!parsed) {
          setUsageFetching(false);
          setRefreshing(false);
          break;
        }
        const tf = parsed.timeframe ?? usageTimeframeRef.current;
        const applyMode = usageDashboardApplyMode({
          messageTimeframe: tf,
          currentTimeframe: usageTimeframeRef.current,
          messageRequestId: message.requestId,
          latestRequestIdForTimeframe: usageFetchRequestIdByTfRef.current[tf],
        });
        if (applyMode === "stale") {
          break;
        }
        setUsageByTimeframe((prev) => ({ ...prev, [tf]: parsed }));
        if (applyMode === "display") {
          setUsage(parsed);
        }
        if (tf === usageTimeframeRef.current) {
          setUsageFetching(false);
          setRefreshing(false);
        }
        break;
      }
      case "setup/status":
        setSetupStatus(message.status);
        setSetupLoading(false);
        break;
      case "settings/quota":
        try {
          setQuotaSettings(JSON.parse(message.payloadJson));
        } catch {
          setQuotaSettings(null);
        }
        break;
      case "agents/data":
        setAgentsData(message.payload);
        setAgentsLoading(false);
        break;
      case "timeline/file":
        if (
          message.requestId &&
          message.requestId === sidebarFilePreviewRequestIdRef.current
        ) {
          setSidebarFilePreview({
            file: message.fileQuery,
            entries: message.sessions,
            loading: false,
          });
          break;
        }
        setTimelineFile(message.fileQuery);
        setTimelineEntries(message.sessions);
        setTimelineLoading(false);
        break;
      case "search/preview-results":
        if (
          message.requestId &&
          sidebarMessageSearchRequestIdRef.current &&
          message.requestId !== sidebarMessageSearchRequestIdRef.current
        ) {
          break;
        }
        setSidebarMessageSearchPreview({
          query: message.query,
          sessions: message.sessions,
          loading: false,
        });
        break;
      case "ui/toast":
        setToast(message.message);
        setSetupLoading(false);
        break;
      case "ui/navigate": {
        const viewMap: Record<string, AppView> = {
          detail: "session",
          search: "search",
          timeline: "search",
          diff: "diff",
          dashboard: "dashboard",
          agents: "agents",
          setup: "setup",
        };
        const nextView = viewMap[message.view] ?? "sessions";
        setView(nextView);
        if (message.view === "timeline") {
          setSearchPageMode("file");
        }
        if (nextView === "agents") {
          setAgentsLoading(true);
          bridgeRef.current?.send({
            type: "agents/scan",
            requestId: nextRequestId(),
          });
        }
        if (message.sessionId) {
          const requestId = nextRequestId();
          activeSessionIdRef.current = message.sessionId;
          sessionOpenRequestIdRef.current = requestId;
          setSessionId(message.sessionId);
          setJumpTurn(message.turn);
          setTurns([]);
          setSessionTitle("");
          setSessionMeta(null);
          setSessionTruncated(false);
          setChanges(null);
          setDetailLoading(true);
          bridgeRef.current?.send({
            type: "session/open",
            requestId,
            sessionId: message.sessionId,
            turn: message.turn,
          });
        }
        break;
      }
      case "host/refresh":
        if (listEverLoadedRef.current) {
          const requestId = nextRequestId();
          listRequestIdRef.current = requestId;
          bridgeRef.current?.send({
            type: "sessions/list",
            requestId,
            limit: listLimitRef.current,
          });
        } else {
          refreshAllRef.current();
        }
        break;
      case "index/status":
        setIndexStatus({
          state: message.state,
          pauseReason: message.pauseReason,
          scanned: message.scanned,
          total: message.total,
          indexed: message.indexed,
          loadRatio: message.loadRatio,
        });
        if (message.state === "scanning") {
          setIndexPausedDismissed(false);
        }
        break;
      case "error":
        setToast(message.message);
        setSearchLoading(false);
        setDetailLoading(false);
        setRefreshing(false);
        setListLoading(false);
        setSetupLoading(false);
        setAgentsLoading(false);
        setTimelineLoading(false);
        break;
      default:
        break;
    }
  }, []);

  const bridge = useMemo(() => createBridge({ onMessage: handleMessage }), [handleMessage]);
  bridgeRef.current = bridge;

  const fetchSessionsList = useCallback(() => {
    const requestId = nextRequestId();
    listRequestIdRef.current = requestId;
    setListLoading(true);
    setRefreshing(true);
    bridge.send({
      type: "sessions/list",
      requestId,
      limit: listLimitRef.current,
    });
  }, [bridge]);

  const refreshAll = useCallback(() => {
    fetchSessionsList();
    sendUsageFetch(usageTimeframeRef.current);
    if (view === "setup" || setupStatus === null) {
      setSetupLoading(true);
      bridge.send({ type: "setup/status", requestId: nextRequestId() });
    }
  }, [bridge, view, setupStatus, sendUsageFetch, fetchSessionsList]);

  refreshAllRef.current = refreshAll;

  useEffect(() => {
    bridge.send({ type: "init", requestId: nextRequestId() });
    setSetupLoading(true);
    fetchSessionsList();
    sendUsageFetch(usageTimeframeRef.current);
    bridge.send({ type: "setup/status", requestId: nextRequestId() });
    return () => bridge.dispose();
  }, [bridge, sendUsageFetch, fetchSessionsList]);

  useEffect(() => {
    if (view === "setup" && !setupStatus && !setupLoading) {
      setSetupLoading(true);
      bridge.send({ type: "setup/status", requestId: nextRequestId() });
    }
  }, [view, setupStatus, setupLoading, bridge]);

  useEffect(() => {
    if (view !== "agents") return;
    setAgentsLoading(true);
    bridge.send({ type: "agents/scan", requestId: nextRequestId() });
  }, [view, bridge]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!detailLoading || !sessionId) return;
    const timer = window.setTimeout(() => {
      setDetailLoading(false);
      setToast(t("app.sessionLoadTimeout"));
    }, 12_000);
    return () => window.clearTimeout(timer);
  }, [detailLoading, sessionId]);

  const openSession = useCallback(
    (id: SessionId, turn?: number, targetView: AppView = "session", inplace = false) => {
      const requestId = nextRequestId();
      activeSessionIdRef.current = id;
      sessionOpenRequestIdRef.current = requestId;
      const anchor =
        listSessions.find((s) => s.session_id === id) ??
        searchResults.find((s) => s.session_id === id);
      setSessionId(id);
      setJumpTurn(turn);
      setTurns([]);
      setSessionTitle(anchor?.title ?? "");
      setSessionMeta(
        anchor
          ? {
              cwd: anchor.cwd,
              provider: anchor.provider,
              lastModified: anchor.last_modified,
              modelsUsed: anchor.model ? [anchor.model] : undefined,
              filesChanged: anchor.files_changed,
              messageCount: anchor.message_count,
              totalTurns: anchor.turn_count,
              totalCost: anchor.estimated_cost_usd,
            }
          : null,
      );
      setSessionTruncated(false);
      setChanges(null);
      setDetailLoading(true);
      if (inplace) {
        setSessionsScreen("history");
        setView("sessions");
      } else {
        setView(targetView);
      }
      bridge.send({
        type: "session/open",
        requestId,
        sessionId: id,
        turn,
      });
    },
    [bridge, listSessions, searchResults],
  );

  const openPanel = useCallback(
    (id: SessionId, turn?: number) => {
      bridge.send({
        type: "panel/open",
        requestId: nextRequestId(),
        view: "session",
        sessionId: id,
        turn,
      });
    },
    [bridge],
  );

  const openDiffForSession = useCallback(
    (id: SessionId, filePath?: string) => {
      overlayReturnViewRef.current =
        view === "session" || sessionsScreen === "history" ? "session" : "sessions";
      setSessionId(id);
      setView("diff");
      setChanges(null);
      bridge.send({
        type: "changes/load",
        requestId: nextRequestId(),
        sessionId: id,
        format: filePath ? "diff" : "summary",
        file: filePath,
      });
    },
    [bridge, view, sessionsScreen],
  );

  const onSearch = useCallback(
    (params: {
      query: string;
      mode: "quick" | "deep";
      cursor?: string;
      append?: boolean;
      requestId?: string;
    }) => {
      setSearchLoading(true);
      searchAppendRef.current = Boolean(params.append);
      if (!params.append) setSearchResults([]);
      setSearchQuery(params.query);
      setSearchMode(params.mode);
      if (params.requestId) {
        activeSearchRequestIdRef.current = params.requestId;
      }
      searchStartMsRef.current = performance.now();
      setSearchElapsedMs(undefined);
    },
    [],
  );

  const runSearchFromSessions = useCallback(
    (query: string, mode: "quick" | "deep") => {
      overlayReturnViewRef.current = "sessions";
      setSearchPageMode("fulltext");
      setView("search");
      const requestId = nextRequestId();
      onSearch({ query, mode, requestId });
      bridge.send({
        type: "search",
        requestId,
        query,
        mode,
      });
    },
    [onSearch, bridge],
  );

  const clearSidebarFilePreview = useCallback(() => {
    sidebarFilePreviewRequestIdRef.current = undefined;
    setSidebarFilePreview(null);
  }, []);

  const clearSidebarMessageSearchPreview = useCallback(() => {
    sidebarMessageSearchRequestIdRef.current = undefined;
    setSidebarMessageSearchPreview(null);
  }, []);

  const previewMessageSearchInSidebar = useCallback(
    (query: string) => {
      const requestId = nextRequestId();
      sidebarMessageSearchRequestIdRef.current = requestId;
      setSidebarMessageSearchPreview({ query, sessions: [], loading: true });
      bridge.send({ type: "search/preview", requestId, query, limit: 100 });
    },
    [bridge],
  );

  const previewFileInSidebar = useCallback(
    (file: string) => {
      const requestId = nextRequestId();
      sidebarFilePreviewRequestIdRef.current = requestId;
      setSidebarFilePreview({ file, entries: [], loading: true });
      bridge.send({ type: "timeline/open", requestId, file });
    },
    [bridge],
  );

  const runFileSearchFromSessions = useCallback(
    (file: string) => {
      overlayReturnViewRef.current = "sessions";
      clearSidebarFilePreview();
      setSearchPageMode("file");
      setView("search");
      setTimelineFile(file);
      setTimelineEntries([]);
      setTimelineLoading(true);
      const requestId = nextRequestId();
      bridge.send({ type: "timeline/open", requestId, file });
    },
    [bridge, clearSidebarFilePreview],
  );

  const loadAllSessions = useCallback(() => {
    listLimitRef.current = 10_000;
    listNextOffsetRef.current = 0;
    fetchSessionsList();
  }, [fetchSessionsList]);

  const allSessionsLoaded =
    totalCount > 0 && listSessions.length >= totalCount;
  const totalCost = allSessionsLoaded
    ? sumSessionCost(listSessions)
    : usage?.totals?.estimated_cost_usd;
  const changeFiles = summariesFromChanges(changes);

  const sessionsHistory =
    sessionsScreen === "history" && sessionId
      ? {
          sessionId,
          title: sessionTitle,
          turns,
          meta: sessionMeta,
          truncated: sessionTruncated,
          pendingTurn: jumpTurn,
          changeFiles: changes?.session_id === sessionId ? changeFiles : [],
        }
      : null;

  return (
    <div className={`app-shell mode-${layoutMode}`}>
      <Nav
        active={view}
        layoutMode={layoutMode}
        sessionsScreen={sessionsScreen}
        onChange={(v) => {
          setView(v);
          if (v === "sessions" && view === "sessions") {
            setSessionsScreen("list");
          }
        }}
        onRefresh={refreshAll}
        refreshing={refreshing}
      />
      {indexStatus ? (
        <IndexStatusBanner
          status={indexStatus}
          dismissed={indexPausedDismissed}
          onDismiss={() => setIndexPausedDismissed(true)}
        />
      ) : null}
      <main className="app-main">
        <div
          className="sessions-tab-host"
          style={{ display: view === "sessions" ? undefined : "none" }}
          aria-hidden={view !== "sessions"}
        >
          <SessionsView
            sessions={listSessions}
            loadedCount={listSessions.length}
            totalCount={totalCount}
            totalCostUsd={totalCost}
            facets={listFacets}
            currentWorkspace={currentWorkspace}
            loading={listLoading}
            listEverLoaded={listEverLoaded}
            send={bridge.send}
            history={sessionsHistory}
            detailLoading={detailLoading}
            sessionListPrefs={sessionListPrefs}
            onSessionListPrefsChange={setSessionListPrefs}
            layoutMode={layoutMode}
            onOpenHistory={(id) =>
              sessionListPrefs.openChatInEditor
                ? openPanel(id)
                : openSession(id, undefined, "sessions", true)
            }
            onBackFromHistory={() => setSessionsScreen("list")}
            onOpenPanel={(id) => openPanel(id)}
            onRunSearch={runSearchFromSessions}
            onRunFileSearch={runFileSearchFromSessions}
            onPreviewFile={previewFileInSidebar}
            onClearFilePreview={clearSidebarFilePreview}
            sidebarFilePreview={sidebarFilePreview}
            onPreviewMessageSearch={previewMessageSearchInSidebar}
            onClearMessageSearchPreview={clearSidebarMessageSearchPreview}
            sidebarMessageSearchPreview={sidebarMessageSearchPreview}
            onLoadAll={loadAllSessions}
            onToast={setToast}
            onViewDiff={openDiffForSession}
          />
        </div>
        {view === "session" ? (
          <SessionDetailView
            key={sessionId ?? "session-none"}
            sessionId={sessionId}
            title={sessionTitle}
            turns={turns}
            meta={sessionMeta}
            truncated={sessionTruncated}
            pendingTurn={jumpTurn}
            loading={detailLoading}
            send={bridge.send}
            onToast={setToast}
            onBack={() => {
              setView("sessions");
              setSessionsScreen("list");
            }}
            changeFiles={changes?.session_id === sessionId ? changeFiles : []}
            onViewDiff={
              sessionId ? (filePath) => openDiffForSession(sessionId, filePath) : undefined
            }
          />
        ) : null}
        {view === "search" ? (
          <SearchView
            onBack={() => {
              setView(overlayReturnViewRef.current);
              if (overlayReturnViewRef.current === "sessions") {
                setSessionsScreen("list");
              }
            }}
            send={bridge.send}
            results={searchResults}
            query={searchQuery}
            mode={searchMode}
            hint={searchHint}
            nextCursor={searchCursor}
            loading={searchLoading}
            elapsedMs={searchElapsedMs}
            onOpenSession={(id) => openSession(id)}
            onSearch={onSearch}
            initialPageMode={searchPageMode}
            timelineEntries={timelineEntries}
            timelineFileQuery={timelineFile}
            timelineLoading={timelineLoading}
            onTimelineQueryStart={() => setTimelineLoading(true)}
          />
        ) : null}
        {view === "diff" ? (
          <DiffReviewView
            onBack={() => {
              const back = overlayReturnViewRef.current;
              setView(back);
              if (back === "sessions") setSessionsScreen(sessionId ? "history" : "list");
            }}
            sessionId={sessionId}
            send={bridge.send}
            changesPayload={changes}
            onSelectSession={(id) => openSession(id)}
          />
        ) : null}
        {view === "dashboard" ? (
          <DashboardView
            layoutMode={layoutMode}
            daemonConnected={daemonConnected}
            data={usage}
            timeframe={usageTimeframe}
            onTimeframeChange={(tf) => {
              setUsageTimeframe(tf);
              const cached = usageByTimeframeRef.current[tf];
              if (cached) {
                setUsage(cached);
                sendUsageFetch(tf, { background: true });
              } else {
                setUsage(null);
                sendUsageFetch(tf);
              }
            }}
            usageFetching={usageFetching}
            send={bridge.send}
            onRefresh={() => sendUsageFetch(usageTimeframe, { background: Boolean(usage) })}
            onQuotaRefresh={() => sendQuotaRefresh(true)}
          />
        ) : null}
        {view === "agents" ? (
          <AgentsView
            data={agentsData}
            loading={agentsLoading}
            send={bridge.send}
            onRefresh={() => {
              setAgentsLoading(true);
              bridge.send({ type: "agents/scan", requestId: nextRequestId() });
            }}
          />
        ) : null}
        {view === "setup" ? (
          <SetupView
            quotaSettings={quotaSettings}
            status={setupStatus}
            loading={setupLoading}
            send={bridge.send}
            onRefresh={() => {
              setSetupLoading(true);
              bridge.send({ type: "setup/status", requestId: nextRequestId() });
            }}
          />
        ) : null}
      </main>
      {bridge.mockMode ? <div className="mock-banner">{t("app.mockBanner")}</div> : null}
      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}