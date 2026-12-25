import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { SessionListPrefs } from "../lib/session-list-prefs.js";
import {
  SESSION_LIST_SORT_OPTIONS,
  type SessionListSortKey,
} from "../lib/session-list-sort.js";
import { IconSliders } from "./icons.js";

export function SessionsListSortMenu({
  prefs,
  onChange,
  layoutMode = "sidebar",
}: {
  prefs: SessionListPrefs;
  onChange: (patch: Partial<SessionListPrefs>) => void;
  layoutMode?: "sidebar" | "panel";
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelPos, setPanelPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !panelRef.current) return;
    const pad = 8;
    const tr = triggerRef.current.getBoundingClientRect();
    const pr = panelRef.current.getBoundingClientRect();
    let left = tr.right - pr.width;
    let top = tr.bottom + 4;
    if (left < pad) left = pad;
    if (left + pr.width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - pr.width - pad);
    }
    if (top + pr.height > window.innerHeight - pad) {
      top = Math.max(pad, tr.top - pr.height - 4);
    }
    setPanelPos({ left, top });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const selectSort = (key: SessionListSortKey) => {
    onChange({ sortKey: key });
  };

  const toggleCompact = () => onChange({ compactRows: !prefs.compactRows });
  const toggleEditor = () => onChange({ openChatInEditor: !prefs.openChatInEditor });

  const panel = open ? (
    <div
      ref={panelRef}
      className="sessions-sort-menu"
      style={
        panelPos
          ? { left: panelPos.left, top: panelPos.top, visibility: "visible" }
          : { left: -9999, top: 0, visibility: "hidden" }
      }
      role="menu"
      aria-label="排序与显示"
    >
      <div className="sessions-sort-section-label">排序</div>
      {SESSION_LIST_SORT_OPTIONS.map((opt) => (
        <button
          key={opt.key}
          type="button"
          role="menuitemradio"
          aria-checked={prefs.sortKey === opt.key}
          title={opt.title}
          className={`sessions-sort-row ${prefs.sortKey === opt.key ? "selected" : ""}`}
          onClick={() => selectSort(opt.key)}
        >
          <span className="sessions-sort-check" aria-hidden>
            {prefs.sortKey === opt.key ? "✓" : ""}
          </span>
          <span>{opt.label}</span>
        </button>
      ))}
      <div className="sessions-sort-section-label">显示</div>
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={prefs.compactRows}
        className={`sessions-sort-row ${prefs.compactRows ? "selected" : ""}`}
        onClick={toggleCompact}
      >
        <span className="sessions-sort-check" aria-hidden>
          {prefs.compactRows ? "✓" : ""}
        </span>
        <span>紧凑行</span>
      </button>
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={prefs.openChatInEditor}
        className={`sessions-sort-row ${prefs.openChatInEditor ? "selected" : ""}`}
        onClick={toggleEditor}
        title="开启后点击会话行将在编辑器区域的主面板打开（panel/open），而非侧边栏内嵌历史"
      >
        <span className="sessions-sort-check" aria-hidden>
          {prefs.openChatInEditor ? "✓" : ""}
        </span>
        <span>在编辑器中打开聊天</span>
      </button>
    </div>
  ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`icon-tab sort-menu-btn ${layoutMode === "sidebar" ? "sort-menu-btn-sidebar" : ""} ${open ? "active" : ""}`}
        title="排序与显示"
        aria-label="排序与显示"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <IconSliders size={layoutMode === "sidebar" ? 13 : 15} />
      </button>
      {panel ? createPortal(panel, document.body) : null}
    </>
  );
}