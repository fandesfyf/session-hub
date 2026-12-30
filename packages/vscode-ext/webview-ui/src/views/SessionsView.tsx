import { useDeferredValue, useEffect, useMemo, useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import { ProjectSelectDropdown } from "../components/ProjectSelectDropdown.js";
import {
  SourceModelDropdown,
  type SourceFilter,
} from "../components/SourceModelDropdown.js";
import { sortProjectSelectItems } from "../lib/project-select-filter.js";
import { SessionContextMenu } from "../components/SessionContextMenu.js";
import { SessionsListSortMenu } from "../components/SessionsListSortMenu.js";
import {
  IconChevron,
  IconFolder,
  IconMore,
  IconOpenPanel,
  IconPin,
  IconSend,
  IconTerminal,
  IconFilter,
  IconCopy,
  ProviderGlyph,
} from "../components/icons.js";
import { HighlightText } from "../lib/highlight.js";
import {
  mergeSessionSearchResults,
  sessionMatchesLocalFields,
  shouldRunSidebarSearchPreview,
} from "../lib/merge-session-search-results.js";
import { formatUsd } from "../lib/format.js";
import type { SessionListPrefs } from "../lib/session-list-prefs.js";
import { providerLabel } from "../lib/facets.js";
import {
  abbreviateHomePath,
  groupSessions,
  projectFolderName,
  projectKey,
  sortProjectGroups,
  sortSessionGroupsByRecency,
  sumSessionCost,
  type ProjectGroup,
} from "../lib/sessions-grouping.js";
import { isCurrentWorkspace, isRecent } from "../lib/session-meta.js";
import {
  shouldShowSessionsEmptyHint,
  shouldShowSessionsInitialLoading,
} from "../lib/session-list-loading.js";
import { timeAgo } from "../lib/time-ago.js";
import type {
  FileChangeSummary,
  SessionAnchor,
  SessionDetailMeta,
  SessionId,
  SessionListFacets,
  SessionTurn,
} from "../types.js";
import { SessionDetailView } from "./SessionDetailView.js";
import { t } from "../lib/i18n.js";

const DEFAULT_VISIBLE = 5;
const PAGE_MORE = 50;

export function SessionsView({
  sessions,
  loadedCount,
  totalCount,
  totalCostUsd,
  facets,
  currentWorkspace,
  loading,
  listEverLoaded = false,
  send,
  history,
  detailLoading,
  onOpenHistory,
  onBackFromHistory,
  onOpenPanel,
  onRunSearch,
  onRunFileSearch,
  onPreviewFile,
  onClearFilePreview,
  sidebarFilePreview,
  onPreviewMessageSearch,
  onClearMessageSearchPreview,
  sidebarMessageSearchPreview,
  onLoadAll,
  onToast,
  onViewDiff,
  sessionListPrefs,
  onSessionListPrefsChange,
  layoutMode = "sidebar",
}: {
  sessions: SessionAnchor[];
  loadedCount: number;
  totalCount: number;
  totalCostUsd?: number;
  facets?: SessionListFacets;
  currentWorkspace?: string;
  loading: boolean;
  listEverLoaded?: boolean;
  send: BridgeSend;
  history: {
    sessionId: SessionId;
    title: string;
    turns: SessionTurn[];
    meta: SessionDetailMeta | null;
    truncated?: boolean;
    pendingTurn?: number;
    changeFiles?: FileChangeSummary[];
  } | null;
  detailLoading: boolean;
  onOpenHistory: (id: SessionId) => void;
  onBackFromHistory: () => void;
  onOpenPanel: (id: SessionId) => void;
  onRunSearch: (query: string, mode: "quick" | "deep") => void;
  onRunFileSearch: (file: string) => void;
  onPreviewFile: (file: string) => void;
  onClearFilePreview: () => void;
  sidebarFilePreview: {
    file: string;
    entries: Array<{
      session_id: SessionId;
      title: string;
      provider: SessionAnchor["provider"];
      change_count: number;
      last_modified: string;
    }>;
    loading: boolean;
  } | null;
  onPreviewMessageSearch: (query: string) => void;
  onClearMessageSearchPreview: () => void;
  sidebarMessageSearchPreview: {
    query: string;
    sessions: SessionAnchor[];
    loading: boolean;
  } | null;
  onLoadAll: () => void;
  onToast: (msg: string) => void;
  onViewDiff?: (sessionId: SessionId, filePath?: string) => void;
  sessionListPrefs?: SessionListPrefs;
  onSessionListPrefsChange?: (patch: Partial<SessionListPrefs>) => void;
  layoutMode?: "sidebar" | "panel";
}) {
  const sortKey = sessionListPrefs?.sortKey ?? "date-desc";
  const groupBy = sessionListPrefs?.groupBy ?? "project";
  const compactRows = sessionListPrefs?.compactRows ?? false;
  const [projectFilter, setProjectFilter] = useState<string>("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>({ kind: "all" });
  const [localQuery, setLocalQuery] = useState("");
  const deferredQuery = useDeferredValue(localQuery);
  const [searchMode, setSearchMode] = useState<"quick" | "deep">("quick");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [visibleCount, setVisibleCount] = useState<Record<string, number>>({});

  const projects = useMemo(() => {
    let rows: { key: string; path: string; count: number }[];
    if (facets?.byProject && facets.byProject.length > 0) {
      rows = facets.byProject.map((p) => ({
        key: p.key,
        path: p.path,
        count: p.count,
      }));
    } else {
      const keys = new Map<string, { count: number; path: string }>();
      for (const s of sessions) {
        const k = projectKey(s);
        const prev = keys.get(k);
        keys.set(k, { count: (prev?.count ?? 0) + 1, path: s.cwd ?? prev?.path ?? "" });
      }
      rows = [...keys.entries()].map(([key, v]) => ({ key, ...v }));
    }
    return sortProjectSelectItems(rows, currentWorkspace);
  }, [sessions, currentWorkspace, facets?.byProject]);

  const rawLocalQuery = deferredQuery.trim();
  const isAtFileQuery = rawLocalQuery.startsWith("@");
  const fileStem = isAtFileQuery ? rawLocalQuery.slice(1).trim() : "";

  useEffect(() => {
    if (!isAtFileQuery || fileStem.length < 3) {
      onClearFilePreview();
      return;
    }
    const t = window.setTimeout(() => onPreviewFile(fileStem), 120);
    return () => window.clearTimeout(t);
  }, [isAtFileQuery, fileStem, onPreviewFile, onClearFilePreview]);

  useEffect(() => {
    if (isAtFileQuery || !shouldRunSidebarSearchPreview(rawLocalQuery)) {
      onClearMessageSearchPreview();
      return;
    }
    const t = window.setTimeout(() => onPreviewMessageSearch(rawLocalQuery), 180);
    return () => window.clearTimeout(t);
  }, [
    isAtFileQuery,
    rawLocalQuery,
    onPreviewMessageSearch,
    onClearMessageSearchPreview,
  ]);

  const loadedById = useMemo(
    () => new Map(sessions.map((s) => [s.session_id, s])),
    [sessions],
  );

  const applySourceAndProjectFilters = useMemo(() => {
    return (list: SessionAnchor[]) => {
      let out = list;
      if (sourceFilter.kind === "provider") {
        out = out.filter((s) => s.provider === sourceFilter.provider);
      } else if (sourceFilter.kind === "model") {
        out = out.filter(
          (s) =>
            s.provider === sourceFilter.provider &&
            (s.model?.trim() || t("sessions.unknownModelParen")) === sourceFilter.model,
        );
      }
      if (projectFilter) {
        out = out.filter((s) => projectKey(s) === projectFilter);
      }
      return out;
    };
  }, [sourceFilter, projectFilter]);

  const filtered = useMemo(() => {
    let list: SessionAnchor[] = sessions;
    if (isAtFileQuery && fileStem.length >= 3) {
      if (
        sidebarFilePreview?.file === fileStem &&
        !sidebarFilePreview.loading
      ) {
        const loadedById = new Map(sessions.map((s) => [s.session_id, s]));
        list = sidebarFilePreview.entries.map((e) => {
          const loaded = loadedById.get(e.session_id);
          if (loaded) {
            return loaded;
          }
          return {
            session_id: e.session_id,
            title: e.title,
            provider: e.provider,
            last_modified: e.last_modified,
            preview: t("sessions.fileChangePreview", { count: e.change_count }),
          };
        });
      } else if (sidebarFilePreview?.loading && sidebarFilePreview.file === fileStem) {
        list = [];
      } else {
        list = [];
      }
    }
    list = applySourceAndProjectFilters(list);
    if (!isAtFileQuery && rawLocalQuery) {
      const localMatched = list.filter((s) => sessionMatchesLocalFields(s, rawLocalQuery));
      const previewReady =
        sidebarMessageSearchPreview?.query === rawLocalQuery &&
        !sidebarMessageSearchPreview.loading;
      if (shouldRunSidebarSearchPreview(rawLocalQuery) && previewReady) {
        const remoteFiltered = applySourceAndProjectFilters(
          sidebarMessageSearchPreview.sessions,
        );
        list = mergeSessionSearchResults(
          loadedById,
          localMatched,
          remoteFiltered,
          rawLocalQuery,
        );
      } else if (rawLocalQuery) {
        list = localMatched;
      }
    }
    return list;
  }, [
    sessions,
    loadedById,
    applySourceAndProjectFilters,
    rawLocalQuery,
    isAtFileQuery,
    fileStem,
    sidebarFilePreview,
    sidebarMessageSearchPreview,
  ]);

  const groups = useMemo(() => {
    const grouped = groupSessions(filtered, groupBy, sortKey);
    if (groupBy === "project") {
      return sortProjectGroups(grouped, currentWorkspace);
    }
    if (groupBy === "none") {
      return grouped;
    }
    return sortSessionGroupsByRecency(grouped);
  }, [filtered, currentWorkspace, sortKey, groupBy]);

  const hasMore = totalCount > loadedCount;

  const filePreviewPending =
    isAtFileQuery &&
    fileStem.length >= 3 &&
    (sidebarFilePreview?.file !== fileStem || Boolean(sidebarFilePreview?.loading));

  const messageSearchPreviewPending =
    !isAtFileQuery &&
    shouldRunSidebarSearchPreview(rawLocalQuery) &&
    (sidebarMessageSearchPreview?.query !== rawLocalQuery ||
      Boolean(sidebarMessageSearchPreview?.loading));

  if (history) {
    return (
      <SessionDetailView
        key={history.sessionId}
        embedded
        sessionId={history.sessionId}
        title={history.title}
        turns={history.turns}
        meta={history.meta}
        truncated={history.truncated}
        pendingTurn={history.pendingTurn}
        loading={detailLoading}
        send={send}
        onBack={onBackFromHistory}
        onToast={onToast}
        onOpenPanel={() => onOpenPanel(history.sessionId)}
        changeFiles={history.changeFiles ?? []}
        onViewDiff={
          onViewDiff
            ? (filePath) => onViewDiff(history.sessionId, filePath)
            : undefined
        }
      />
    );
  }

  return (
    <div className="sessions-view view-page">
      <div className="filter-bar filter-bar-v2">
        <ProjectSelectDropdown
          projects={projects}
          totalCount={totalCount}
          value={projectFilter}
          onChange={setProjectFilter}
          currentWorkspace={currentWorkspace}
        />
        <SourceModelDropdown
          sessions={sessions}
          totalCount={totalCount}
          facetsFromHost={facets}
          filter={sourceFilter}
          onChange={setSourceFilter}
        />
        {sessionListPrefs && onSessionListPrefsChange ? (
          <SessionsListSortMenu
            prefs={sessionListPrefs}
            onChange={onSessionListPrefsChange}
            layoutMode={layoutMode}
          />
        ) : null}
      </div>

      <div className="stats-row">
        <span>
          {t("sessions.loaded")}{" "}
          <strong className="tabular">{loadedCount.toLocaleString()}</strong>
          {" "}
          {t("sessions.of")}{" "}
          <span className="tabular">{totalCount.toLocaleString()}</span> {t("sessions.unit")}
        </span>
        {hasMore ? (
          <button type="button" className="link-btn" onClick={onLoadAll}>
            {t("sessions.loadAll")}
          </button>
        ) : null}
        {totalCostUsd !== undefined ? (
          <span className="stats-cost tabular">{formatUsd(totalCostUsd)}</span>
        ) : null}
        {loading && loadedCount === 0 ? <span className="muted">{t("sessions.refreshing")}</span> : null}
      </div>

      <form
        className="session-search"
        onSubmit={(e) => {
          e.preventDefault();
          const q = localQuery.trim();
          if (!q) return;
          if (q.startsWith("@")) {
            const file = q.slice(1).trim();
            if (file.length < 3) return;
            onRunFileSearch(file);
            return;
          }
          onRunSearch(q, searchMode);
        }}
      >
        <input
          className="session-search-input"
          value={localQuery}
          onChange={(e) => setLocalQuery(e.target.value)}
          placeholder={t("sessions.searchPlaceholder")}
        />
        <button
          type="button"
          className="session-search-icon"
          title={
            searchMode === "quick" ? t("sessions.searchModeQuick") : t("sessions.searchModeDeep")
          }
          onClick={() => setSearchMode((m) => (m === "quick" ? "deep" : "quick"))}
        >
          <IconFilter size={13} />
          <span className="mode-tag">{searchMode}</span>
        </button>
        <button type="submit" className="session-search-icon" title={t("sessions.searchSubmitTitle")}>
          <IconSend size={13} />
        </button>
      </form>
      {isAtFileQuery && fileStem ? (
        <p className="muted search-enter-hint">
          {filePreviewPending
            ? t("sessions.searchingByFile", { file: fileStem })
            : t("sessions.searchByFileHint", { file: fileStem })}
        </p>
      ) : rawLocalQuery ? (
        <p className="muted search-enter-hint">
          {messageSearchPreviewPending
            ? t("sessions.searchingFulltext", { query: rawLocalQuery })
            : t("sessions.searchFulltextHint", { query: rawLocalQuery })}
        </p>
      ) : null}

      <div className={`session-groups ${compactRows ? "compact-rows" : ""}`}>
        {groups.length === 0 ? (
          filePreviewPending ? (
            <p className="muted empty-hint">
              {t("sessions.searchingByFileEmpty", { file: fileStem })}
            </p>
          ) : messageSearchPreviewPending ? (
            <p className="muted empty-hint">{t("sessions.searchingFulltextEmpty")}</p>
          ) : shouldShowSessionsInitialLoading(sessions.length, loading, listEverLoaded) ? (
            <div className="sessions-loading-center" role="status">
              <span className="sessions-loading-spinner" aria-hidden />
              <span>{t("sessions.loading")}</span>
            </div>
          ) : shouldShowSessionsEmptyHint(sessions.length, loading, listEverLoaded) ? (
            <p className="muted empty-hint">{t("sessions.empty")}</p>
          ) : (
            <p className="muted empty-hint">{t("sessions.noMatch")}</p>
          )
        ) : groupBy === "none" ? (
          <FlatSessionList
            sessions={groups[0]?.sessions ?? []}
            compactRows={compactRows}
            highlightQuery={localQuery.trim()}
            onOpen={onOpenHistory}
            onOpenPanel={onOpenPanel}
            send={send}
            onToast={onToast}
          />
        ) : (
          groups.map((g) => (
            <ProjectGroupBlock
              key={`${g.groupBy}-${g.key}-${g.path}`}
              group={g}
              currentWorkspace={currentWorkspace}
              collapsed={collapsed[g.key] ?? false}
              visible={visibleCount[g.key] ?? DEFAULT_VISIBLE}
              onToggleCollapse={() =>
                setCollapsed((c) => ({ ...c, [g.key]: !(c[g.key] ?? false) }))
              }
              onShowMore={(n) => setVisibleCount((v) => ({ ...v, [g.key]: n }))}
              onOpen={onOpenHistory}
              onOpenPanel={onOpenPanel}
              send={send}
              onToast={onToast}
              highlightQuery={localQuery.trim()}
              compactRows={compactRows}
            />
          ))
        )}
      </div>
    </div>
  );
}

function FlatSessionList({
  sessions,
  compactRows,
  highlightQuery,
  onOpen,
  onOpenPanel,
  send,
  onToast,
}: {
  sessions: SessionAnchor[];
  compactRows?: boolean;
  highlightQuery?: string;
  onOpen: (id: SessionId) => void;
  onOpenPanel: (id: SessionId) => void;
  send: BridgeSend;
  onToast: (msg: string) => void;
}) {
  return (
    <ul className={`session-rows ${compactRows ? "compact-rows" : ""}`}>
      {sessions.map((s) => (
        <SessionRow
          key={s.session_id}
          session={s}
          compactRows={compactRows}
          highlightQuery={highlightQuery}
          bodyPreviewQuery={
            highlightQuery && !s.title.toLowerCase().includes(highlightQuery.toLowerCase())
              ? highlightQuery
              : undefined
          }
          onOpen={() => onOpen(s.session_id)}
          onOpenPanel={() => onOpenPanel(s.session_id)}
          send={send}
          onToast={onToast}
        />
      ))}
    </ul>
  );
}

function ProjectGroupBlock({
  group,
  currentWorkspace,
  collapsed,
  visible,
  onToggleCollapse,
  onShowMore,
  onOpen,
  onOpenPanel,
  send,
  onToast,
  highlightQuery,
  compactRows,
}: {
  group: ProjectGroup;
  currentWorkspace?: string;
  collapsed: boolean;
  visible: number;
  onToggleCollapse: () => void;
  onShowMore: (n: number) => void;
  onOpen: (id: SessionId) => void;
  onOpenPanel: (id: SessionId) => void;
  send: BridgeSend;
  onToast: (msg: string) => void;
  highlightQuery?: string;
  compactRows?: boolean;
}) {
  const total = group.sessions.length;
  const shown = group.sessions.slice(0, visible);
  const cost = sumSessionCost(group.sessions);
  const isCurrent =
    group.groupBy === "project" && isCurrentWorkspace(group.path, currentWorkspace);

  const folderLabel = projectFolderName(group.path);
  const pathLabel = group.path ? abbreviateHomePath(group.path) : "";
  const provider = group.provider;
  const modelTitle =
    group.groupBy === "model"
      ? group.modelLabel ?? t("sort.unknownModel")
      : "";

  const groupIcon =
    group.groupBy === "provider" && provider ? (
      <ProviderGlyph provider={provider} size={14} />
    ) : (
      <IconFolder />
    );

  const titlePrimary =
    group.groupBy === "provider" && provider
      ? providerLabel(provider)
      : group.groupBy === "model"
        ? modelTitle
        : folderLabel;

  return (
    <section className="project-group">
      <div className="group-header-row">
        <button type="button" className="group-header" onClick={onToggleCollapse}>
          <IconChevron open={!collapsed} />
          {groupIcon}
          <span className="group-name-row">
            <span className="group-title-block">
              <span className="group-name">{titlePrimary}</span>
              {group.groupBy === "project" && pathLabel && pathLabel !== folderLabel ? (
                <span className="group-path" title={group.path}>
                  {pathLabel}
                </span>
              ) : null}
            </span>
            {isCurrent ? <span className="badge-current">{t("sessions.badgeCurrent")}</span> : null}
          </span>
          <span className="group-meta tabular">
            <span>{total}</span>
            {cost > 0 ? <span>{formatUsd(cost)}</span> : null}
          </span>
        </button>
        {group.groupBy === "project" && group.path ? (
          <button
            type="button"
            className="group-copy-path"
            title={t("sessions.copyCwdTitle")}
            aria-label={t("sessions.copyCwdAria")}
            onClick={(e) => {
              e.stopPropagation();
              send({
                type: "host/copy-text",
                requestId: nextRequestId(),
                text: group.path,
                label: t("sessions.cwdClipboardLabel"),
              });
              onToast(t("toast.copyCwd"));
            }}
          >
            <IconCopy size={12} />
          </button>
        ) : null}
      </div>
      {!collapsed ? (
        <>
          <ul className={`session-rows ${compactRows ? "compact-rows" : ""}`}>
            {shown.map((s) => (
              <SessionRow
                key={s.session_id}
                session={s}
                compactRows={compactRows}
                highlightQuery={highlightQuery}
                bodyPreviewQuery={
                  highlightQuery && !s.title.toLowerCase().includes(highlightQuery.toLowerCase())
                    ? highlightQuery
                    : undefined
                }
                onOpen={() => onOpen(s.session_id)}
                onOpenPanel={() => onOpenPanel(s.session_id)}
                send={send}
                onToast={onToast}
              />
            ))}
          </ul>
          {total > DEFAULT_VISIBLE ? (
            <div className="group-footer">
              {total > visible ? (
                <>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => onShowMore(visible + PAGE_MORE)}
                  >
                    {t("sessions.showMore", { n: PAGE_MORE })}
                  </button>
                  <span className="dot-sep">·</span>
                  <button type="button" className="link-btn" onClick={() => onShowMore(total)}>
                    {t("sessions.showAll", { total })}
                  </button>
                  <span className="dot-sep">·</span>
                </>
              ) : null}
              {visible > DEFAULT_VISIBLE ? (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onShowMore(DEFAULT_VISIBLE)}
                >
                  {t("sessions.collapseGroup")}
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function SessionRow({
  session,
  compactRows,
  highlightQuery,
  bodyPreviewQuery,
  onOpen,
  onOpenPanel,
  send,
  onToast,
}: {
  session: SessionAnchor;
  compactRows?: boolean;
  highlightQuery?: string;
  /** When set, show session.preview snippet (message-body hit) under the title. */
  bodyPreviewQuery?: string;
  onOpen: () => void;
  onOpenPanel: () => void;
  send: BridgeSend;
  onToast: (msg: string) => void;
}) {
  const [hover, setHover] = useState(false);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const recent = isRecent(session.last_modified);

  const menuHandlers = {
    onRename: () => {
      send({
        type: "host/rename",
        requestId: nextRequestId(),
        sessionId: session.session_id,
        title: session.title,
      });
    },
    onPinToggle: () => {
      send({
        type: "meta",
        requestId: nextRequestId(),
        sessionId: session.session_id,
        action: session.pinned ? "unpin" : "pin",
      });
    },
    onArchive: () => {
      send({
        type: "host/archive",
        requestId: nextRequestId(),
        sessionId: session.session_id,
      });
      onToast(t("toast.archiveRequested"));
    },
    onHide: () => {
      send({
        type: "meta",
        requestId: nextRequestId(),
        sessionId: session.session_id,
        action: "hide",
      });
    },
    onDelete: () => {
      send({
        type: "meta",
        requestId: nextRequestId(),
        sessionId: session.session_id,
        action: "delete",
      });
    },
    onExport: () => {
      send({
        type: "host/export",
        requestId: nextRequestId(),
        sessionId: session.session_id,
      });
      onToast(t("toast.exportRequested"));
    },
    onCopyResume: () => {
      send({
        type: "host/resume",
        requestId: nextRequestId(),
        sessionId: session.session_id,
        copyOnly: true,
        cwd: session.cwd,
      });
      onToast(t("toast.copyResumeRequested"));
    },
    onCopyId: () => {
      send({
        type: "host/copy-text",
        requestId: nextRequestId(),
        text: session.session_id,
        label: t("sessions.sessionIdLabel"),
      });
      onToast(t("toast.copySessionIdRequested"));
    },
  };

  const openMenu = (clientX: number, clientY: number) => {
    setMenuAt({ x: clientX, y: clientY });
  };

  return (
    <li
      className={`session-row ${compactRows ? "compact" : ""}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(e.clientX, e.clientY);
      }}
    >
      <button type="button" className="session-row-main" onClick={onOpen}>
        <span className="pv-badge">
          <ProviderGlyph provider={session.provider} size={15} />
        </span>
        <span className="session-title-block">
          <span className="session-title-ellipsis">
            {highlightQuery ? (
              <HighlightText text={session.title} query={highlightQuery} />
            ) : (
              session.title
            )}
          </span>
          {bodyPreviewQuery && session.preview ? (
            <span className="session-row-preview muted" title={session.preview}>
              <HighlightText text={session.preview} query={bodyPreviewQuery} />
            </span>
          ) : null}
        </span>
        <span className="session-time-wrap tabular">
          <span className="session-time">{timeAgo(session.last_modified)}</span>
          {recent ? <span className="recent-dot" title={t("sessions.recentUpdated")} /> : null}
        </span>
      </button>
      <div
        className={`row-actions ${hover ? "" : "row-actions-dormant"}`}
        aria-hidden={!hover}
      >
          <button
            type="button"
            title={t("sessions.resumeTitle")}
            onClick={(e) => {
              e.stopPropagation();
              send({
                type: "host/resume",
                requestId: nextRequestId(),
                sessionId: session.session_id,
                cwd: session.cwd,
              });
              onToast(t("toast.resumeRequested"));
            }}
          >
            <IconTerminal size={15} />
          </button>
          <button
            type="button"
            title={t("sessions.copyResumeTitle")}
            onClick={(e) => {
              e.stopPropagation();
              send({
                type: "host/resume",
                requestId: nextRequestId(),
                sessionId: session.session_id,
                copyOnly: true,
                cwd: session.cwd,
              });
              onToast(t("toast.copyResumeDone"));
            }}
          >
            <IconCopy size={15} />
          </button>
          <button
            type="button"
            title={t("sessions.openInPanelTitle")}
            onClick={(e) => {
              e.stopPropagation();
              onOpenPanel();
            }}
          >
            <IconOpenPanel size={15} />
          </button>
          <button
            type="button"
            title={session.pinned ? t("sessions.unpin") : t("detail.pin")}
            onClick={(e) => {
              e.stopPropagation();
              menuHandlers.onPinToggle();
            }}
          >
            <IconPin size={15} />
          </button>
          <button
            type="button"
            title={t("sessions.moreActions")}
            onClick={(e) => {
              e.stopPropagation();
              const rect = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
              openMenu(rect.left, rect.bottom + 4);
            }}
          >
            <IconMore size={15} />
          </button>
        </div>
      {menuAt ? (
        <SessionContextMenu
          x={menuAt.x}
          y={menuAt.y}
          pinned={session.pinned}
          onClose={() => setMenuAt(null)}
          handlers={menuHandlers}
        />
      ) : null}
    </li>
  );
}