import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "../lib/i18n.js";

export type SessionContextMenuHandlers = {
  onRename: () => void;
  onPinToggle: () => void;
  onArchive: () => void;
  onHide: () => void;
  onDelete: () => void;
  onExport: () => void;
  onCopyResume: () => void;
  onCopyId: () => void;
};

export function SessionContextMenu({
  x,
  y,
  pinned,
  onClose,
  handlers,
}: {
  x: number;
  y: number;
  pinned?: boolean;
  onClose: () => void;
  handlers: SessionContextMenuHandlers;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const deleteLabel = t("ctx.delete");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (deleteConfirm) {
        setDeleteConfirm(false);
      } else {
        onClose();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onScroll = () => onClose();
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [onClose, deleteConfirm]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pad = 8;
    const rect = el.getBoundingClientRect();
    let left = x;
    let top = y;
    if (left + rect.width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - rect.width - pad);
    }
    if (top + rect.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - rect.height - pad);
    }
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [x, y, deleteConfirm]);

  const items: Array<{ label: string; action: () => void; danger?: boolean }> = [
    { label: t("detail.rename"), action: handlers.onRename },
    { label: pinned ? t("ctx.unpin") : t("detail.pin"), action: handlers.onPinToggle },
    { label: t("ctx.archive"), action: handlers.onArchive },
    { label: t("ctx.hide"), action: handlers.onHide },
    { label: deleteLabel, action: () => setDeleteConfirm(true), danger: true },
    { label: t("ctx.exportMarkdown"), action: handlers.onExport },
    { label: t("ctx.copyResume"), action: handlers.onCopyResume },
    { label: t("ctx.copySessionId"), action: handlers.onCopyId },
  ];

  return createPortal(
    <div
      ref={ref}
      className="session-ctx-menu"
      style={{ left: x, top: y }}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
    >
      {deleteConfirm ? (
        <div className="session-ctx-delete-confirm" role="group" aria-label={t("ctx.deleteConfirmAria")}>
          <p className="session-ctx-delete-prompt">{t("ctx.deleteConfirm")}</p>
          <div className="session-ctx-delete-actions">
            <button
              type="button"
              className="session-ctx-item danger"
              onClick={() => {
                handlers.onDelete();
                onClose();
              }}
            >
              {deleteLabel}
            </button>
            <button
              type="button"
              className="session-ctx-item"
              onClick={() => setDeleteConfirm(false)}
            >
              {t("ctx.cancel")}
            </button>
          </div>
        </div>
      ) : (
        items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className={item.danger ? "session-ctx-item danger" : "session-ctx-item"}
            onClick={() => {
              item.action();
              if (item.label !== deleteLabel) onClose();
            }}
          >
            {item.label}
          </button>
        ))
      )}
    </div>,
    document.body,
  );
}