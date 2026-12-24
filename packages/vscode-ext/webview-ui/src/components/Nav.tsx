import type { SessionListPrefs } from "../lib/session-list-prefs.js";
import type { AppView, WebviewLayoutMode } from "../types.js";
import { SessionsListSortMenu } from "./SessionsListSortMenu.js";
import {
  IconAgents,
  IconChart,
  IconRefresh,
  IconSessions,
  IconSetup,
} from "./icons.js";

type NavTab = "sessions" | "dashboard" | "agents" | "setup";

const NAV_TABS: NavTab[] = ["sessions", "dashboard", "agents", "setup"];

const SHORT_LABELS: Record<NavTab, string> = {
  sessions: "列表",
  dashboard: "用量",
  agents: "配置",
  setup: "设置",
};

const PANEL_LABELS: Record<NavTab, string> = {
  sessions: "会话",
  dashboard: "仪表板",
  agents: "代理",
  setup: "设置",
};

const TOOLTIPS: Record<NavTab, string> = {
  sessions: "会话列表",
  dashboard: "用量仪表板",
  agents: "各代理的 Skill、规则与 MCP",
  setup: "Session Hub MCP/Skill 安装",
};

function tabIdFromView(active: AppView, sessionsScreen: "list" | "history"): NavTab {
  if (active === "sessions" || active === "session" || sessionsScreen === "history") {
    return "sessions";
  }
  if (active === "dashboard") return "dashboard";
  if (active === "agents") return "agents";
  if (active === "setup") return "setup";
  return "sessions";
}

function IconForTab({ tab }: { tab: NavTab }) {
  switch (tab) {
    case "dashboard":
      return <IconChart size={15} />;
    case "agents":
      return <IconAgents size={15} />;
    case "setup":
      return <IconSetup size={15} />;
    default:
      return <IconSessions size={15} />;
  }
}

export function Nav({
  active,
  onChange,
  onRefresh,
  refreshing,
  layoutMode = "sidebar",
  sessionsScreen = "list",
  sessionListPrefs,
  onSessionListPrefsChange,
}: {
  active: AppView;
  onChange: (v: AppView) => void;
  onRefresh: () => void;
  refreshing?: boolean;
  layoutMode?: WebviewLayoutMode;
  sessionsScreen?: "list" | "history";
  sessionListPrefs?: SessionListPrefs;
  onSessionListPrefsChange?: (patch: Partial<SessionListPrefs>) => void;
}) {
  const currentTab = tabIdFromView(active, sessionsScreen);
  const isSidebar = layoutMode === "sidebar";
  const showSortMenu =
    currentTab === "sessions" && sessionListPrefs && onSessionListPrefsChange;

  const onTab = (id: NavTab) => {
    onChange(id);
  };

  if (isSidebar) {
    return (
      <header className="toolbar toolbar-sidebar">
        <nav className="icon-rail labeled" role="tablist" aria-label="视图">
          {NAV_TABS.map((id) => {
            const isActive = currentTab === id;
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
                <IconForTab tab={id} />
                <span className="nav-tab-label">{SHORT_LABELS[id]}</span>
              </button>
            );
          })}
        </nav>
        <div className="toolbar-trailing">
          {showSortMenu ? (
            <SessionsListSortMenu
              prefs={sessionListPrefs}
              onChange={onSessionListPrefsChange}
              layoutMode="sidebar"
            />
          ) : null}
          <button
            type="button"
            className="icon-tab refresh-btn"
            title="刷新"
            disabled={refreshing}
            onClick={onRefresh}
          >
            <IconRefresh size={15} className={refreshing ? "spin" : undefined} />
          </button>
        </div>
      </header>
    );
  }

  return (
    <header className="toolbar">
      <nav className="pill-nav" role="tablist" aria-label="视图">
        {NAV_TABS.map((id) => {
          const isActive = currentTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              title={TOOLTIPS[id]}
              aria-selected={isActive}
              className={isActive ? "pill-tab active" : "pill-tab"}
              onClick={() => onTab(id)}
            >
              <IconForTab tab={id} />
              <span>{PANEL_LABELS[id]}</span>
            </button>
          );
        })}
      </nav>
      <div className="toolbar-trailing">
        {showSortMenu ? (
          <SessionsListSortMenu
            prefs={sessionListPrefs}
            onChange={onSessionListPrefsChange}
            layoutMode="panel"
          />
        ) : null}
        <button
          type="button"
          className="icon-tab refresh-btn"
          title="刷新"
          disabled={refreshing}
          onClick={onRefresh}
        >
          <IconRefresh size={15} className={refreshing ? "spin" : undefined} />
        </button>
      </div>
    </header>
  );
}