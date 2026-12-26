import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import {
  filterProjectSelectItems,
  sortProjectSelectItems,
  type ProjectSelectItem,
} from "../lib/project-select-filter.js";
import { isCurrentWorkspace } from "../lib/session-meta.js";
import {
  projectFolderName,
  shortenPathForDisplay,
} from "../lib/sessions-grouping.js";
import { t } from "../lib/i18n.js";
import { IconChevron, IconFolder } from "./icons.js";

export function ProjectSelectDropdown({
  projects,
  totalCount,
  value,
  onChange,
  currentWorkspace,
}: {
  projects: ProjectSelectItem[];
  totalCount: number;
  value: string;
  onChange: (projectKey: string) => void;
  currentWorkspace?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [panelPos, setPanelPos] = useState<{ left: number; top: number } | null>(
    null,
  );

  const sorted = useMemo(
    () => sortProjectSelectItems(projects, currentWorkspace),
    [projects, currentWorkspace],
  );

  const filtered = useMemo(
    () => filterProjectSelectItems(sorted, search),
    [sorted, search],
  );

  const selected = useMemo(
    () => projects.find((p) => p.key === value),
    [projects, value],
  );

  const triggerLabel = value
    ? projectFolderName(selected?.path ?? value)
    : t("project.all");

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !panelRef.current) return;
    const pad = 8;
    const tr = triggerRef.current.getBoundingClientRect();
    const pr = panelRef.current.getBoundingClientRect();
    const width = Math.min(Math.max(tr.width, 240), 320, window.innerWidth - pad * 2);
    let left = tr.left;
    let top = tr.bottom + 4;
    if (left + width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - width - pad);
    }
    if (top + pr.height > window.innerHeight - pad) {
      top = Math.max(pad, tr.top - pr.height - 4);
    }
    setPanelPos({ left, top });
    panelRef.current.style.width = `${width}px`;
  }, [open, search, filtered.length]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setSearch("");
      }
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
      setSearch("");
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const pick = (key: string) => {
    onChange(key);
    setOpen(false);
    setSearch("");
  };

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (filtered.length > 0) {
      pick(filtered[0]!.key);
    } else {
      pick("");
    }
  };

  const panel = open ? (
    <div
      ref={panelRef}
      className="project-select-panel"
      style={
        panelPos
          ? { left: panelPos.left, top: panelPos.top, visibility: "visible" }
          : { left: -9999, top: 0, visibility: "hidden" }
      }
      role="listbox"
      aria-label={t("project.ariaList")}
    >
      <div className="project-select-search-wrap">
        <input
          ref={searchRef}
          type="text"
          className="project-select-search"
          value={search}
          placeholder={t("project.searchPlaceholder")}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={onSearchKeyDown}
          aria-label={t("project.searchAria")}
        />
        {search ? (
          <button
            type="button"
            className="project-select-search-clear"
            aria-label={t("project.clearSearch")}
            onClick={() => {
              setSearch("");
              searchRef.current?.focus();
            }}
          >
            ×
          </button>
        ) : null}
      </div>

      <button
        type="button"
        role="option"
        aria-selected={!value}
        className={`project-select-row all-row ${!value ? "selected" : ""}`}
        onClick={() => pick("")}
      >
        <span className="project-select-check" aria-hidden>
          {!value ? "✓" : ""}
        </span>
        <span className="project-select-row-body">
          <span className="project-select-main">
            <span className="project-select-name">{t("project.all")}</span>
            <span className="project-select-count tabular-nums">
              {totalCount.toLocaleString()}
            </span>
          </span>
        </span>
      </button>

      {filtered.length === 0 ? (
        <p className="project-select-empty muted">{t("project.noMatch")}</p>
      ) : (
        filtered.map((item) => {
          const isCurrent = isCurrentWorkspace(item.path, currentWorkspace);
          const selectedRow = value === item.key;
          const folder = projectFolderName(item.path);
          const pathLabel = item.path ? shortenPathForDisplay(item.path) : "";
          return (
            <button
              key={`${item.key}\0${item.path}`}
              type="button"
              role="option"
              aria-selected={selectedRow}
              className={`project-select-row ${selectedRow ? "selected" : ""}`}
              onClick={() => pick(item.key)}
            >
              <span className="project-select-check" aria-hidden>
                {selectedRow ? "✓" : ""}
              </span>
              <span className="project-select-row-body">
                <span className="project-select-main">
                  <span className="project-select-name-row">
                    <span className="project-select-name">{folder}</span>
                    {isCurrent ? (
                      <span className="badge-current project-select-badge">
                        {t("project.current")}
                      </span>
                    ) : null}
                  </span>
                  <span className="project-select-count tabular-nums">
                    {item.count.toLocaleString()}
                  </span>
                </span>
                {pathLabel ? (
                  <span className="project-select-path" title={item.path}>
                    {pathLabel}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })
      )}
    </div>
  ) : null;

  return (
    <div className="project-select-dropdown">
      <button
        ref={triggerRef}
        type="button"
        className={`project-select-trigger ${open ? "open" : ""}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={selected?.path ?? t("project.all")}
        onClick={() => setOpen((v) => !v)}
      >
        {value ? (
          <IconFolder size={12} className="project-select-trigger-icon" />
        ) : (
          <span className="project-select-globe" aria-hidden>
            🌐
          </span>
        )}
        <span className="project-select-trigger-label">{triggerLabel}</span>
        <IconChevron open={open} size={10} />
      </button>
      {panel ? createPortal(panel, document.body) : null}
    </div>
  );
}