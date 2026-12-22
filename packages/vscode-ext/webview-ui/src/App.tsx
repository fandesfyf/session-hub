import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Nav } from "./components/Nav.js";
import { createBridge, nextRequestId, type InboundMessage } from "./bridge.js";
import type { AppView, SessionAnchor, SessionId, SessionTurn, UsageDashboardPayload } from "./types.js";
import { SessionDetailView } from "./views/SessionDetailView.js";
import { SearchView } from "./views/SearchView.js";
import { DiffReviewView } from "./views/DiffReviewView.js";
import { DashboardView } from "./views/DashboardView.js";
import type { SessionChangesPayload } from "./types.js";

export function App() {
  const [view, setView] = useState<AppView>("session");
  const [daemonConnected, setDaemonConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [sessionId, setSessionId] = useState<SessionId | null>(null);
  const [sessionTitle, setSessionTitle] = useState("");
  const [turns, setTurns] = useState<SessionTurn[]>([]);
  const [sessionTruncated, setSessionTruncated] = useState(false);
  const [jumpTurn, setJumpTurn] = useState<number | undefined>();

  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"quick" | "deep">("quick");
  const [searchResults, setSearchResults] = useState<SessionAnchor[]>([]);
  const [searchHint, setSearchHint] = useState<string | undefined>();
  const [searchCursor, setSearchCursor] = useState<string | undefined>();
  const [searchLoading, setSearchLoading] = useState(false);

  const [changes, setChanges] = useState<SessionChangesPayload | null>(null);
  const [usage, setUsage] = useState<UsageDashboardPayload | null>(null);
  const searchAppendRef = useRef(false);

  const handleMessage = useCallback((message: InboundMessage) => {
    switch (message.type) {
      case "ready":
        setDaemonConnected(message.daemonConnected);
        break;
      case "session/detail": {
        setSessionId(message.sessionId);
        setSessionTitle(message.title);
        setSessionTruncated(Boolean(message.truncated));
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
        break;
      case "error":
        setToast(message.message);
        setSearchLoading(false);
        break;
      default:
        break;
    }
  }, []);

  const bridge = useMemo(() => createBridge({ onMessage: handleMessage }), [handleMessage]);

  useEffect(() => {
    bridge.send({ type: "init", requestId: nextRequestId() });
    return () => bridge.dispose();
  }, [bridge]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const openSession = useCallback(
    (id: SessionId, turn?: number) => {
      setSessionId(id);
      setJumpTurn(turn);
      setView("session");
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

  const onSearch = useCallback(
    (params: {
      query: string;
      mode: "quick" | "deep";
      cursor?: string;
      append?: boolean;
    }) => {
      setSearchLoading(true);
      searchAppendRef.current = Boolean(params.append);
      if (!params.append) {
        setSearchResults([]);
      }
      setSearchQuery(params.query);
      setSearchMode(params.mode);
    },
    [],
  );

  return (
    <div className="app-shell">
      <Nav active={view} onChange={setView} daemonConnected={daemonConnected} />
      <main className="app-main">
        {view === "session" ? (
          <SessionDetailView
            sessionId={sessionId}
            title={sessionTitle}
            turns={turns}
            truncated={sessionTruncated}
            pendingTurn={jumpTurn}
            send={bridge.send}
            onToast={setToast}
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
            onOpenSession={openSession}
            onSearch={onSearch}
          />
        ) : null}
        {view === "diff" ? (
          <DiffReviewView
            sessionId={sessionId}
            send={bridge.send}
            changesPayload={changes}
            onSelectSession={(id) => {
              setSessionId(id);
              openSession(id);
            }}
          />
        ) : null}
        {view === "dashboard" ? (
          <DashboardView
            data={usage}
            send={bridge.send}
            onRefresh={() => bridge.send({ type: "usage/fetch", requestId: nextRequestId() })}
          />
        ) : null}
      </main>
      {bridge.mockMode ? <div className="mock-banner">本地 Mock 预览模式</div> : null}
      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}