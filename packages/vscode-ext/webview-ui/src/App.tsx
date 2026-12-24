import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
} from "./types.js";
import { SessionDetailView } from "./views/SessionDetailView.js";
import { SearchView } from "./views/SearchView.js";
import { DiffReviewView } from "./views/DiffReviewView.js";
import { DashboardView } from "./views/DashboardView.js";
import { SessionsView } from "./views/SessionsView.js";
import { SetupView } from "./views/SetupView.js";
import { TimelineView } from "./views/TimelineView.js";
import type { SessionChangesPayload } from "./types.js";
import { isFileChangeDiff } from "./types-guards.js";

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
  const [, setDaemonConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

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

  const [changes, setChanges] = useState<SessionChangesPayload | null>(null);
  const [usage, setUsage] = useState<UsageDashboardPayload | null>(null);
  const [setupStatus, setSetupStatus] = useState<SetupStatusPayload | null>(null);
  const [setupLoading, setSetupLoading] = useState(false);

  const [timelineFile, setTimelineFile] = useState("");
  const [timelineEntries, setTimelineEntries] = useState<FileTimelineEntry[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const searchAppendRef = useRef(false);
  const listLimitRef = useRef(50);
  const refreshAllRef = useRef<() => void>(() => undefined);
  const bridgeRef = useRef<ReturnType<typeof createBridge> | null>(null);

  const handleMessage = useCallback((message: InboundMessage) => {
    switch (message.type) {
      case "ready":
        setDaemonConnected(message.daemonConnected);
        if (message.mode) setLayoutMode(message.mode);
        break;
      case "sessions/list":
        setListSessions(message.sessions);
        setTotalCount(message.totalCount ?? message.sessions.length);
        setListFacets(message.facets);
        if (message.currentWorkspace) setCurrentWorkspace(message.currentWorkspace);
        setRefreshing(false);
        break;
      case "session/detail": {
        setSessionId(message.sessionId);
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
        setSearchQuery(message.query);
        setSearchMode(message.mode);
        setSearchHint(message.hint);
        setSearchCursor(message.nextCursor);
        setSearchResults((prev) =>
          searchAppendRef.current ? [...prev, ...message.sessions] : message.sessions,
        );
        searchAppendRef.current = false;
        setSearchLoading(false);
        break;
      case "changes/detail":
        try {
          setChanges(JSON.parse(message.payloadJson) as SessionChangesPayload);
        } catch {
          setChanges(null);
        }
        break;
      case "usage/dashboard":
        try {
          setUsage(JSON.parse(message.payloadJson) as UsageDashboardPayload);
        } catch {
          setUsage(null);
        }
        setRefreshing(false);
        break;
      case "setup/status":
        setSetupStatus(message.status);
        setSetupLoading(false);
        break;
      case "timeline/file":
        setTimelineFile(message.fileQuery);
        setTimelineEntries(message.sessions);
        setTimelineLoading(false);
        break;
      case "ui/navigate": {
        const viewMap: Record<string, AppView> = {
          detail: "session",
          search: "search",
          diff: "diff",
          dashboard: "dashboard",
          setup: "setup",
        };
        const nextView = viewMap[message.view] ?? "sessions";
        setView(nextView);
        if (message.sessionId) {
          setSessionId(message.sessionId);
          setJumpTurn(message.turn);
          setDetailLoading(true);
          bridgeRef.current?.send({
            type: "session/open",
            requestId: nextRequestId(),
            sessionId: message.sessionId,
            turn: message.turn,
          });
        }
        break;
      }
      case "host/refresh":
        refreshAllRef.current();
        break;
      case "error":
        setToast(message.message);
        setSearchLoading(false);
        setDetailLoading(false);
        setRefreshing(false);
        setSetupLoading(false);
        setTimelineLoading(false);
        break;
      default:
        break;
    }
  }, []);

  const bridge = useMemo(() => createBridge({ onMessage: handleMessage }), [handleMessage]);
  bridgeRef.current = bridge;

  const refreshAll = useCallback(() => {
    setRefreshing(true);
    bridge.send({
      type: "sessions/list",
      requestId: nextRequestId(),
      limit: listLimitRef.current,
    });
    bridge.send({ type: "usage/fetch", requestId: nextRequestId() });
    if (view === "setup" || setupStatus === null) {
      setSetupLoading(true);
      bridge.send({ type: "setup/status", requestId: nextRequestId() });
    }
  }, [bridge, view, setupStatus]);

  refreshAllRef.current = refreshAll;

  useEffect(() => {
    bridge.send({ type: "init", requestId: nextRequestId() });
    setRefreshing(true);
    setSetupLoading(true);
    bridge.send({ type: "sessions/list", requestId: nextRequestId(), limit: listLimitRef.current });
    bridge.send({ type: "usage/fetch", requestId: nextRequestId() });
    bridge.send({ type: "setup/status", requestId: nextRequestId() });
    return () => bridge.dispose();
  }, [bridge]);

  useEffect(() => {
    if (view === "setup" && !setupStatus && !setupLoading) {
      setSetupLoading(true);
      bridge.send({ type: "setup/status", requestId: nextRequestId() });
    }
  }, [view, setupStatus, setupLoading, bridge]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const openSession = useCallback(
    (id: SessionId, turn?: number, targetView: AppView = "session", inplace = false) => {
      setSessionId(id);
      setJumpTurn(turn);
      setDetailLoading(true);
      setChanges(null);
      if (inplace) {
        setSessionsScreen("history");
        setView("sessions");
      } else {
        setView(targetView);
      }
      setSearchLoading(true);
      bridge.send({
        type: "session/open",
        requestId: nextRequestId(),
        sessionId: id,
        turn,
      });
    },
    [bridge],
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

  const onSearch = useCallback(
    (params: {
      query: string;
      mode: "quick" | "deep";
      cursor?: string;
      append?: boolean;
    }) => {
      setSearchLoading(true);
      searchAppendRef.current = Boolean(params.append);
      if (!params.append) setSearchResults([]);
      setSearchQuery(params.query);
      setSearchMode(params.mode);
    },
    [],
  );

  const runSearchFromSessions = useCallback(
    (query: string, mode: "quick" | "deep") => {
      setView("search");
      onSearch({ query, mode });
      bridge.send({
        type: "search",
        requestId: nextRequestId(),
        query,
        mode,
      });
    },
    [bridge, onSearch],
  );

  const loadAllSessions = useCallback(() => {
    listLimitRef.current = 100;
    setRefreshing(true);
    bridge.send({
      type: "sessions/list",
      requestId: nextRequestId(),
      limit: 100,
    });
  }, [bridge]);

  const totalCost = usage?.totals?.estimated_cost_usd;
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
        active={view === "sessions" && sessionsScreen === "history" ? "sessions" : view}
        onChange={(v) => {
          setView(v);
          if (v === "sessions") setSessionsScreen("list");
        }}
        onRefresh={refreshAll}
        refreshing={refreshing}
      />
      <main className="app-main">
        {view === "sessions" ? (
          <SessionsView
            sessions={listSessions}
            loadedCount={listSessions.length}
            totalCount={totalCount}
            totalCostUsd={totalCost}
            facets={listFacets}
            currentWorkspace={currentWorkspace}
            loading={refreshing}
            send={bridge.send}
            history={sessionsHistory}
            detailLoading={detailLoading}
            onOpenHistory={(id) => openSession(id, undefined, "sessions", true)}
            onBackFromHistory={() => setSessionsScreen("list")}
            onOpenPanel={(id) => openPanel(id)}
            onRunSearch={runSearchFromSessions}
            onLoadAll={loadAllSessions}
            onToast={setToast}
          />
        ) : null}
        {view === "session" ? (
          <SessionDetailView
            sessionId={sessionId}
            title={sessionTitle}
            turns={turns}
            meta={sessionMeta}
            truncated={sessionTruncated}
            pendingTurn={jumpTurn}
            loading={detailLoading}
            send={bridge.send}
            onToast={setToast}
            changeFiles={changes?.session_id === sessionId ? changeFiles : []}
          />
        ) : null}
        {view === "search" ? (
          <SearchView
            send={bridge.send}
            results={searchResults}
            query={searchQuery}
            mode={searchMode}
            hint={searchHint}
            nextCursor={searchCursor}
            loading={searchLoading}
            onOpenSession={(id) => openSession(id)}
            onSearch={onSearch}
          />
        ) : null}
        {view === "diff" ? (
          <DiffReviewView
            sessionId={sessionId}
            send={bridge.send}
            changesPayload={changes}
            onSelectSession={(id) => openSession(id)}
          />
        ) : null}
        {view === "timeline" ? (
          <TimelineView
            entries={timelineEntries}
            fileQuery={timelineFile}
            loading={timelineLoading}
            send={bridge.send}
            onOpenSession={(id) => openSession(id)}
            onQueryStart={() => setTimelineLoading(true)}
          />
        ) : null}
        {view === "dashboard" ? (
          <DashboardView
            data={usage}
            send={bridge.send}
            onRefresh={() => {
              setRefreshing(true);
              bridge.send({ type: "usage/fetch", requestId: nextRequestId() });
            }}
          />
        ) : null}
        {view === "setup" ? (
          <SetupView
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
      {bridge.mockMode ? <div className="mock-banner">本地 Mock 预览模式</div> : null}
      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}