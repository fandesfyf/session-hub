import type { AppView } from "../types.js";
import {
  IconChart,
  IconDiff,
  IconRefresh,
  IconSearch,
  IconSessions,
  IconSetup,
} from "./icons.js";

const ICON_VIEWS: AppView[] = ["search", "diff", "dashboard", "setup"];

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

export function Nav({
  active,
  onChange,
  onRefresh,
  refreshing,
}: {
  active: AppView;
  onChange: (v: AppView) => void;
  onRefresh: () => void;
  refreshing?: boolean;
}) {
  const sessionsActive = active === "sessions" || active === "session";
  const searchActive = active === "search" || active === "timeline";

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
          {ICON_VIEWS.map((id) => (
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
              onClick={() => onChange(id === "search" ? "search" : id)}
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