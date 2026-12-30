import { useMemo, useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import { ProviderGlyph } from "../components/icons.js";
import { t } from "../lib/i18n.js";
import {
  PRIMARY_PROVIDER_IDS,
  type AgentMcpEntry,
  type AgentRuleEntry,
  type AgentSkillEntry,
  type AgentsScanPayload,
  type ProviderId,
} from "../types.js";

type AgentSubTab = "skills" | "rules" | "mcp";

function shortPath(p: string): string {
  const home = p.replace(/^\/home\/[^/]+/, "~");
  if (home.length <= 48) return home;
  return `…${home.slice(-45)}`;
}

function filterText(
  items: Array<{ name: string; path?: string; configPath?: string; description?: string; preview?: string; command?: string }>,
  q: string,
) {
  const needle = q.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((it) => {
    const hay = [it.name, it.path, it.configPath, it.description, it.preview, it.command]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(needle);
  });
}

export function AgentsView({
  data,
  loading,
  send,
  onRefresh,
}: {
  data: AgentsScanPayload | null;
  loading: boolean;
  send: BridgeSend;
  onRefresh: () => void;
}) {
  const [subTab, setSubTab] = useState<AgentSubTab>("skills");
  const [provider, setProvider] = useState<ProviderId | "all">("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => {
    const c: Record<ProviderId, { skills: number; rules: number; mcp: number }> = Object.fromEntries(
      PRIMARY_PROVIDER_IDS.map((p) => [p, { skills: 0, rules: 0, mcp: 0 }]),
    ) as Record<ProviderId, { skills: number; rules: number; mcp: number }>;
    if (!data) return c;
    for (const s of data.skills) c[s.provider].skills += 1;
    for (const r of data.rules) c[r.provider].rules += 1;
    for (const m of data.mcp) c[m.provider].mcp += 1;
    return c;
  }, [data]);

  const items = useMemo(() => {
    if (!data) return [] as Array<AgentSkillEntry | AgentRuleEntry | AgentMcpEntry>;
    const pool =
      subTab === "skills" ? data.skills : subTab === "rules" ? data.rules : data.mcp;
    const byProvider =
      provider === "all" ? pool : pool.filter((x) => x.provider === provider);
    return filterText(byProvider, query) as typeof pool;
  }, [data, subTab, provider, query]);

  const openFile = (path: string) => {
    send({ type: "host/open-file", requestId: nextRequestId(), path });
  };

  return (
    <div className="agents-view view-page">
      <div className="agents-toolbar">
        <input
          type="search"
          className="agents-search"
          placeholder={t("agents.filterPlaceholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" className="btn" disabled={loading} onClick={onRefresh}>
          {t("nav.refresh")}
        </button>
      </div>

      <div className="agents-provider-pills">
        <button
          type="button"
          className={provider === "all" ? "pill active" : "pill"}
          onClick={() => setProvider("all")}
        >
          {t("agents.all")}
        </button>
        {PRIMARY_PROVIDER_IDS.map((p) => {
          const n = counts[p].skills + counts[p].rules + counts[p].mcp;
          return (
            <button
              key={p}
              type="button"
              className={provider === p ? "pill active" : "pill"}
              onClick={() => setProvider(p)}
              title={p}
            >
              <ProviderGlyph provider={p} size={12} />
              <span className="pill-count">{n}</span>
            </button>
          );
        })}
      </div>

      <div className="segmented agents-subtabs">
        {(
          [
            ["skills", "Skills"],
            ["rules", "Rules"],
            ["mcp", "MCP"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={subTab === id ? "seg active" : "seg"}
            onClick={() => setSubTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && !data ? <p className="muted">{t("agents.scanning")}</p> : null}

      {data?.scanError ? (
        <p className="agents-empty muted">
          {t("agents.scanErrorPrefix")}
          {data.scanError}
        </p>
      ) : null}

      {data && items.length === 0 ? (
        <p className="agents-empty muted">
          {provider === "all"
            ? subTab === "skills"
              ? t("agents.emptySkills")
              : subTab === "rules"
                ? t("agents.emptyRules")
                : t("agents.emptyMcp")
            : t("agents.emptyProvider")}
        </p>
      ) : null}

      <ul className="agents-card-list">
        {items.map((item) => {
          if (subTab === "mcp") {
            const m = item as AgentMcpEntry;
            return (
              <li key={`${m.provider}-${m.name}-${m.configPath}`} className="agents-card">
                <div className="agents-card-head">
                  <ProviderGlyph provider={m.provider} size={14} />
                  <span className="agents-card-title">{m.name}</span>
                  <span className={`scope-badge ${m.scope}`}>
                    {m.scope === "global" ? t("agents.scopeGlobal") : t("agents.scopeProject")}
                  </span>
                </div>
                <p className="agents-card-meta muted">
                  {m.enabled === false ? t("agents.disabledPrefix") : ""}
                  {m.transport}
                  {m.command ? ` · ${m.command}` : ""}
                  {m.url ? ` · ${m.url}` : ""}
                  {m.envKeys?.length ? ` · env: ${m.envKeys.join(", ")}` : ""}
                </p>
                <p className="agents-card-path muted">{shortPath(m.configPath)}</p>
                <button type="button" className="btn btn-sm" onClick={() => openFile(m.configPath)}>
                  {t("agents.open")}
                </button>
              </li>
            );
          }
          const row = item as AgentSkillEntry | AgentRuleEntry;
          const filePath = row.path;
          const blurb =
            subTab === "skills"
              ? (row as AgentSkillEntry).description
              : (row as AgentRuleEntry).preview;
          return (
            <li key={`${row.provider}-${row.name}-${filePath}`} className="agents-card">
              <div className="agents-card-head">
                <ProviderGlyph provider={row.provider} size={14} />
                <span className="agents-card-title">{row.name}</span>
                <span className={`scope-badge ${row.scope}`}>
                  {row.scope === "global" ? t("agents.scopeGlobal") : t("agents.scopeProject")}
                </span>
              </div>
              {blurb ? <p className="agents-card-blurb">{blurb}</p> : null}
              <p className="agents-card-path muted">{shortPath(filePath)}</p>
              <button type="button" className="btn btn-sm" onClick={() => openFile(filePath)}>
                {t("agents.open")}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}