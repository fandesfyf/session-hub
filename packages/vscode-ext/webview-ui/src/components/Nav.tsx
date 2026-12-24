import type { AppView, WebviewLayoutMode } from "../types.js";
import {
  IconChart,
  IconDiff,
  IconRefresh,
  IconSearch,
  IconSessions,
  IconSetup,
} from "./icons.js";

const PANEL_ICON_VIEWS: AppView[] = ["search", "diff", "dashboard", "setup"];

const SIDEBAR_VIEWS: AppView[] = ["sessions", "search", "diff", "dashboard", "setup"];

const SHORT_LABELS: Record<AppView, string> = {
  sessions: "列表",
  session: "详情",
  search: "搜索",
  diff: "改动",
  timeline: "文件",
  dashboard: "用量",
  setup: "设置",
};

const TOOLTIPS: Record<AppView, string> = {
  sessions: "会话列表",
  session: "会话详情",
  search: "全文搜索",
  diff: "变更与 Diff",
  timeline: "文件时间线",
  dashboard: "用量与曲线",
  setup: "MCP 与 Skill 安装",
};

function IconForView({ view }: { view: AppView }) {
  switch (view) {
    case "search":
      return <IconSearch size={15} />;
    case "diff":
      return <IconDiff size={15} />;
    case "dashboard":
      return <IconChart size={15} />;
    case "setup":
      return <IconSetup size={15} />;
    default:
      return <IconSessions size={15} />;
  }
}

function viewIsActive(id: AppView, active: AppView, sessionsActive: boolean, searchActive: boolean) {
  if (id === "sessions") return sessionsActive;
  if (id === "search") return searchActive;
  return active === id;
}

export function Nav({
  active,
  onChange,
  onRefresh,
  refreshing,
  layoutMode = "sidebar",
}: {
  active: AppView;
  onChange: (v: AppView) => void;
  onRefresh: () => void;
  refreshing?: boolean;
  layoutMode?: WebviewLayoutMode;
}) {
  const sessionsActive = active === "sessions" || active === "session";
  const searchActive = active === "search" || active === "timeline";
  const isSidebar = layoutMode === "sidebar";

  const onTab = (id: AppView) => {
    if (id === "search") onChange("search");
    else onChange(id);
  };

  if (isSidebar) {
    return (
      <header className="toolbar toolbar-sidebar">
        <nav className="icon-rail labeled" role="tablist" aria-label="视图">
          {SIDEBAR_VIEWS.map((id) => {
            const isActive = viewIsActive(id, active, sessionsActive, searchActive);
            return (
              <button
                key={id}
                type="button"
                role="tab"
                title={TOOLTIPS[id]}
                aria-selected={isActive}
                aria-label={SHORT_LABELS[id]}
                className={isActive ? "icon-tab labeled active" : "icon-tab labeled"}
                onClick={() => onTab(id)}
              >
                <IconForView view={id} />
                <span className="nav-tab-label">{SHORT_LABELS[id]}</span>
              </button>
            );
          })}
        </nav>
        <button
          type="button"
          className="icon-tab refresh-btn"
          title="刷新"
          disabled={refreshing}
          onClick={onRefresh}
        >
          <IconRefresh size={15} className={refreshing ? "spin" : undefined} />
        </button>
      </header>
    );
  }

  return (
    <header className="toolbar">
      <div className="toolbar-left">
        <button
          type="button"
          className={sessionsActive ? "pill-tab active" : "pill-tab"}
          title={TOOLTIPS.sessions}
          onClick={() => onChange("sessions")}
        >
          <IconSessions size={14} />
          <span>会话</span>
        </button>
        <nav className="icon-rail" role="tablist">
          {PANEL_ICON_VIEWS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              title={TOOLTIPS[id]}
              aria-selected={id === "search" ? searchActive : active === id}
              className={
                (id === "search" ? searchActive : active === id)
                  ? "icon-tab active"
                  : "icon-tab"
              }
              onClick={() => onTab(id)}
            >
              <IconForView view={id} />
            </button>
          ))}
        </nav>
      </div>
      <button
        type="button"
        className="icon-tab refresh-btn"
        title="刷新"
        disabled={refreshing}
        onClick={onRefresh}
      >
        <IconRefresh size={15} className={refreshing ? "spin" : undefined} />
      </button>
    </header>
  );
}