import { useMemo, useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import {
  IconChevron,
  IconFolder,
  IconHide,
  IconOpenPanel,
  IconPin,
  IconSend,
  IconTerminal,
  IconFilter,
  ProviderFilterIcon,
  ProviderGlyph,
} from "../components/icons.js";
import { formatUsd } from "../lib/format.js";
import { groupByProject, sumSessionCost, type ProjectGroup } from "../lib/sessions-grouping.js";
import { timeAgo } from "../lib/time-ago.js";
import { PRIMARY_PROVIDER_IDS, type ProviderId, type SessionAnchor, type SessionId } from "../types.js";

const DEFAULT_VISIBLE = 18;
const PAGE_MORE = 50;

export function SessionsView({
  sessions,
  loadedCount,
  totalCount,
  totalCostUsd,
  loading,
  send,
  onOpenSession,
  onOpenPanel,
  onRunSearch,
  onLoadAll,
}: {
  sessions: SessionAnchor[];
  loadedCount: number;
  totalCount: number;
  totalCostUsd?: number;
  loading: boolean;
  send: BridgeSend;
  onOpenSession: (id: SessionId) => void;
  onOpenPanel: (id: SessionId) => void;
  onRunSearch: (query: string, mode: "quick" | "deep") => void;
  onLoadAll: () => void;
}) {
  const [projectFilter, setProjectFilter] = useState<string>("");
  const [providerFilter, setProviderFilter] = useState<ProviderId | "all">("all");
  const [localQuery, setLocalQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"quick" | "deep">("quick");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [visibleCount, setVisibleCount] = useState<Record<string, number>>({});

  const projects = useMemo(() => {
    const keys = new Map<string, number>();
    for (const s of sessions) {
      const k = projectLabel(s);
      keys.set(k, (keys.get(k) ?? 0) + 1);
    }
    return [...keys.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [sessions]);

  const filtered = useMemo(() => {
    let list = sessions;
    if (providerFilter !== "all") {
      list = list.filter((s) => s.provider === providerFilter);
    }
    if (projectFilter) {
      list = list.filter((s) => projectLabel(s) === projectFilter);
    }
    const q = localQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          (s.preview?.toLowerCase().includes(q) ?? false) ||
          (s.cwd?.toLowerCase().includes(q) ?? false),
      );
    }
    return list;
  }, [sessions, providerFilter, projectFilter, localQuery]);

  const groups = useMemo(() => groupByProject(filtered), [filtered]);

  const hasMore = totalCount > loadedCount;

  return (
    <div className="sessions-view view-page">
      <div className="filter-bar">
        <select
          className="select-compact project-select"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          aria-label="项目"
        >
          <option value="">所有项目 ({sessions.length})</option>
          {projects.map(([name, count]) => (
            <option key={name} value={name}>
              {name} ({count})
            </option>
          ))}
        </select>
        <span className="provider-filters">
          <ProviderFilterIcon
            provider="all"
            active={providerFilter === "all"}
            onClick={() => setProviderFilter("all")}
          />
          {PRIMARY_PROVIDER_IDS.map((p) => (
            <ProviderFilterIcon
              key={p}
              provider={p}
              active={providerFilter === p}
              onClick={() => setProviderFilter((cur) => (cur === p ? "all" : p))}
            />
          ))}
        </span>
      </div>

      <div className="stats-row">
        <span>
          已加载{" "}
          <strong className="tabular">{loadedCount.toLocaleString()}</strong>
          {" / "}
          <span className="tabular">{totalCount.toLocaleString()}</span> 个会话
        </span>
        {hasMore ? (
          <button type="button" className="link-btn" onClick={onLoadAll}>
            加载全部
          </button>
        ) : null}
        {totalCostUsd !== undefined ? (
          <span className="stats-cost tabular">{formatUsd(totalCostUsd)}</span>
        ) : null}
        {loading ? <span className="muted">刷新中…</span> : null}
      </div>

      <form
        className="session-search"
        onSubmit={(e) => {
          e.preventDefault();
          const q = localQuery.trim();
          if (!q) return;
          if (q.length >= 2) onRunSearch(q, searchMode);
        }}
      >
        <input
          className="session-search-input"
          value={localQuery}
          onChange={(e) => setLocalQuery(e.target.value)}
          placeholder="搜索消息、工具或代码…"
        />
        <button
          type="button"
          className="session-search-icon"
          title={searchMode === "quick" ? "Quick（点击切 Deep）" : "Deep（点击切 Quick）"}
          onClick={() => setSearchMode((m) => (m === "quick" ? "deep" : "quick"))}
        >
          <IconFilter size={13} />
          <span className="mode-tag">{searchMode}</span>
        </button>
        <button type="submit" className="session-search-icon" title="搜索">
          <IconSend size={13} />
        </button>
      </form>

      <div className="session-groups">
        {groups.length === 0 ? (
          <p className="muted empty-hint">暂无会话。请确认 daemon 已连接并点击刷新。</p>
        ) : (
          groups.map((g) => (
            <ProjectGroupBlock
              key={g.key + g.path}
              group={g}
              collapsed={collapsed[g.key] ?? false}
              visible={visibleCount[g.key] ?? DEFAULT_VISIBLE}
              onToggleCollapse={() =>
                setCollapsed((c) => ({ ...c, [g.key]: !(c[g.key] ?? false) }))
              }
              onShowMore={(n) => setVisibleCount((v) => ({ ...v, [g.key]: n }))}
              onOpen={onOpenSession}
              onOpenPanel={onOpenPanel}
              send={send}
            />
          ))
        )}
      </div>
    </div>
  );
}

function projectLabel(s: SessionAnchor): string {
  const cwd = s.cwd?.trim();
  if (!cwd) return "（无项目路径）";
  const parts = cwd.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] ?? cwd;
}

function ProjectGroupBlock({
  group,
  collapsed,
  visible,
  onToggleCollapse,
  onShowMore,
  onOpen,
  onOpenPanel,
  send,
}: {
  group: ProjectGroup;
  collapsed: boolean;
  visible: number;
  onToggleCollapse: () => void;
  onShowMore: (n: number) => void;
  onOpen: (id: SessionId) => void;
  onOpenPanel: (id: SessionId) => void;
  send: BridgeSend;
}) {
  const total = group.sessions.length;
  const shown = group.sessions.slice(0, visible);
  const cost = sumSessionCost(group.sessions);

  return (
    <section className="project-group">
      <button type="button" className="group-header" onClick={onToggleCollapse}>
        <IconChevron open={!collapsed} />
        <IconFolder />
        <span className="group-name">{group.key}</span>
        <span className="group-meta tabular">
          <span>{total}</span>
          {cost > 0 ? <span>{formatUsd(cost)}</span> : null}
        </span>
      </button>
      {!collapsed ? (
        <>
          <ul className="session-rows">
            {shown.map((s) => (
              <SessionRow
                key={s.session_id}
                session={s}
                onOpen={() => onOpen(s.session_id)}
                onOpenPanel={() => onOpenPanel(s.session_id)}
                send={send}
              />
            ))}
          </ul>
          {total > visible ? (
            <div className="group-footer">
              <button
                type="button"
                className="link-btn"
                onClick={() => onShowMore(visible + PAGE_MORE)}
              >
                再显示 {PAGE_MORE} 个
              </button>
              <span className="dot-sep">·</span>
              <button type="button" className="link-btn" onClick={() => onShowMore(total)}>
                显示全部 ({total})
              </button>
              <span className="dot-sep">·</span>
              <button
                type="button"
                className="link-btn"
                onClick={() => onShowMore(DEFAULT_VISIBLE)}
              >
                收起
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function SessionRow({
  session,
  onOpen,
  onOpenPanel,
  send,
}: {
  session: SessionAnchor;
  onOpen: () => void;
  onOpenPanel: () => void;
  send: BridgeSend;
}) {
  const [hover, setHover] = useState(false);
  return (
    <li
      className="session-row"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button type="button" className="session-row-main" onClick={onOpen}>
        <span className="pv-badge">
          <ProviderGlyph provider={session.provider} size={13} />
        </span>
        <span className="session-title-ellipsis">{session.title}</span>
        <span className="session-time tabular">{timeAgo(session.last_modified)}</span>
      </button>
      {hover ? (
        <div className="row-actions">
          <button
            type="button"
            title="终端 Resume"
            onClick={() =>
              send({ type: "host/resume", requestId: nextRequestId(), sessionId: session.session_id })
            }
          >
            <IconTerminal size={13} />
          </button>
          <button
            type="button"
            title="置顶"
            onClick={() =>
              send({
                type: "meta",
                requestId: nextRequestId(),
                sessionId: session.session_id,
                action: session.pinned ? "unpin" : "pin",
              })
            }
          >
            <IconPin size={13} />
          </button>
          <button
            type="button"
            title="隐藏"
            onClick={() =>
              send({
                type: "meta",
                requestId: nextRequestId(),
                sessionId: session.session_id,
                action: "hide",
              })
            }
          >
            <IconHide size={13} />
          </button>
          <button type="button" title="在主面板打开" onClick={onOpenPanel}>
            <IconOpenPanel size={13} />
          </button>
        </div>
      ) : null}
    </li>
  );
}