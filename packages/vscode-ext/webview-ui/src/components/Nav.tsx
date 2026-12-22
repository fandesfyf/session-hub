import type { AppView } from "../types.js";

const ITEMS: { id: AppView; label: string; icon: string }[] = [
  { id: "session", label: "会话", icon: "💬" },
  { id: "search", label: "搜索", icon: "🔍" },
  { id: "diff", label: "变更", icon: "📝" },
  { id: "dashboard", label: "用量", icon: "📊" },
];

export function Nav({
  active,
  onChange,
  daemonConnected,
}: {
  active: AppView;
  onChange: (v: AppView) => void;
  daemonConnected: boolean;
}) {
  return (
    <header className="app-nav">
      <div className="app-brand">
        <span className="brand-title">Session Hub</span>
        <span className={`daemon-dot ${daemonConnected ? "ok" : "off"}`} title="Daemon" />
      </div>
      <nav className="nav-tabs" role="tablist">
        {ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active === item.id}
            className={active === item.id ? "nav-tab active" : "nav-tab"}
            onClick={() => onChange(item.id)}
          >
            <span className="nav-icon" aria-hidden>
              {item.icon}
            </span>
            {item.label}
          </button>
        ))}
      </nav>
    </header>
  );
}