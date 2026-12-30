import { useEffect, useRef, useState } from "react";
import { mergeFacets, providerLabel } from "../lib/facets.js";
import { t } from "../lib/i18n.js";
import type { ProviderId, SessionAnchor, SessionListFacets } from "../types.js";
import { PRIMARY_PROVIDER_IDS } from "../types.js";
import { IconChevron, ProviderGlyph } from "./icons.js";

export type SourceFilter =
  | { kind: "all" }
  | { kind: "provider"; provider: ProviderId }
  | { kind: "model"; provider: ProviderId; model: string };

export function SourceModelDropdown({
  sessions,
  totalCount,
  facetsFromHost,
  filter,
  onChange,
}: {
  sessions: SessionAnchor[];
  totalCount: number;
  facetsFromHost?: SessionListFacets;
  filter: SourceFilter;
  onChange: (f: SourceFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const facets = mergeFacets(facetsFromHost, sessions, totalCount);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const activeProviders =
    filter.kind === "all"
      ? PRIMARY_PROVIDER_IDS.slice(0, 4)
      : [filter.provider];

  return (
    <div className="source-dropdown-wrap" ref={rootRef}>
      <button
        type="button"
        className={`source-dropdown-trigger ${open ? "open" : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={t("source.title")}
      >
        <span className="source-stack">
          {activeProviders.map((p) => (
            <span key={p} className="stack-icon">
              <ProviderGlyph provider={p} size={11} />
            </span>
          ))}
        </span>
        <IconChevron open={open} size={10} />
      </button>
      {open ? (
        <div className="source-dropdown-panel" role="listbox">
          <button
            type="button"
            className={`source-row highlight ${filter.kind === "all" ? "selected" : ""}`}
            onClick={() => {
              onChange({ kind: "all" });
              setOpen(false);
            }}
          >
            <span>{t("source.allSources")}</span>
            <span className="tabular count">{facets.totalSessions.toLocaleString()}</span>
          </button>
          <div className="source-section-label">{t("source.cli")}</div>
          {PRIMARY_PROVIDER_IDS.map((p) => {
            const row = facets.byProvider[p];
            if (!row || row.count === 0) return null;
            const models = Object.entries(row.models).sort((a, b) => b[1] - a[1]);
            const providerSelected =
              filter.kind === "provider" && filter.provider === p;
            return (
              <div key={p} className="source-provider-block">
                <button
                  type="button"
                  className={`source-row ${providerSelected ? "selected" : ""}`}
                  onClick={() => {
                    onChange(
                      filter.kind === "provider" && filter.provider === p
                        ? { kind: "all" }
                        : { kind: "provider", provider: p },
                    );
                    setOpen(false);
                  }}
                >
                  <span className="source-row-left">
                    <ProviderGlyph provider={p} size={14} />
                    {providerLabel(p)}
                  </span>
                  <span className="tabular count">{row.count}</span>
                </button>
                {models.map(([model, count]) => {
                  const modelSelected =
                    filter.kind === "model" &&
                    filter.provider === p &&
                    filter.model === model;
                  return (
                    <button
                      key={model}
                      type="button"
                      className={`source-row model ${modelSelected ? "selected" : ""}`}
                      onClick={() => {
                        onChange(
                          modelSelected
                            ? { kind: "provider", provider: p }
                            : { kind: "model", provider: p, model },
                        );
                        setOpen(false);
                      }}
                    >
                      <span className="model-name">{model}</span>
                      <span className="tabular count">{count}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}