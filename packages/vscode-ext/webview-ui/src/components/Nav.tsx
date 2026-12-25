import type { AppView, WebviewLayoutMode } from "../types.js";
import { t } from "../lib/i18n.js";
import {
  IconAgents,
  IconChart,
  IconRefresh,
  IconSessions,
  IconSetup,
} from "./icons.js";

type NavTab = "sessions" | "dashboard" | "agents" | "setup";

const NAV_TABS: NavTab[] = ["sessions", "dashboard", "agents", "setup"];

function shortLabel(id: NavTab): string {
  return t(`nav.${id}.short`);
}

function panelLabel(id: NavTab): string {
  return t(`nav.${id}.panel`);
}

function tooltip(id: NavTab): string {
  return t(`nav.${id}.tip`);
}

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
}: {
  active: AppView;
  onChange: (v: AppView) => void;
  onRefresh: () => void;
  refreshing?: boolean;
  layoutMode?: WebviewLayoutMode;
  sessionsScreen?: "list" | "history";
}) {
  const currentTab = tabIdFromView(active, sessionsScreen);
  const isSidebar = layoutMode === "sidebar";

  const onTab = (id: NavTab) => {
    onChange(id);
  };

  if (isSidebar) {
    return (
      <header className="toolbar toolbar-sidebar">
        <nav className="icon-rail labeled" role="tablist" aria-label={t("nav.views")}>
          {NAV_TABS.map((id) => {
            const isActive = currentTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                title={tooltip(id)}
                aria-selected={isActive}
                aria-label={shortLabel(id)}
                className={isActive ? "icon-tab labeled active" : "icon-tab labeled"}
                onClick={() => onTab(id)}
              >
                <IconForTab tab={id} />
                <span className="nav-tab-label">{shortLabel(id)}</span>
              </button>
            );
          })}
        </nav>
        <div className="toolbar-trailing">
          <button
            type="button"
            className="icon-tab refresh-btn"
            title={t("nav.refresh")}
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
      <nav className="pill-nav" role="tablist" aria-label={t("nav.views")}>
        {NAV_TABS.map((id) => {
          const isActive = currentTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              title={tooltip(id)}
              aria-selected={isActive}
              className={isActive ? "pill-tab active" : "pill-tab"}
              onClick={() => onTab(id)}
            >
              <IconForTab tab={id} />
              <span>{panelLabel(id)}</span>
            </button>
          );
        })}
      </nav>
      <div className="toolbar-trailing">
        <button
          type="button"
          className="icon-tab refresh-btn"
          title={t("nav.refresh")}
          disabled={refreshing}
          onClick={onRefresh}
        >
          <IconRefresh size={15} className={refreshing ? "spin" : undefined} />
        </button>
      </div>
    </header>
  );
}