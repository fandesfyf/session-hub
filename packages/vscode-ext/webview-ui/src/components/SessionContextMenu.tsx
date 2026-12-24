import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export type SessionContextMenuHandlers = {
  onRename: () => void;
  onPinToggle: () => void;
  onArchive: () => void;
  onHide: () => void;
  onDelete: () => void | false;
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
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
  }, [onClose]);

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
  }, [x, y]);

  const items: Array<{ label: string; action: () => void | false; danger?: boolean }> = [
    { label: "重命名", action: handlers.onRename },
    { label: pinned ? "取消置顶" : "置顶", action: handlers.onPinToggle },
    { label: "归档", action: handlers.onArchive },
    { label: "隐藏", action: handlers.onHide },
    { label: "删除", action: handlers.onDelete, danger: true },
    { label: "导出 Markdown", action: handlers.onExport },
    { label: "复制 Resume 命令", action: handlers.onCopyResume },
    { label: "复制会话 ID", action: handlers.onCopyId },
  ];

  return createPortal(
    <div
      ref={ref}
      className="session-ctx-menu"
      style={{ left: x, top: y }}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          className={item.danger ? "session-ctx-item danger" : "session-ctx-item"}
          onClick={() => {
            const keepOpen = item.action() === false;
            if (!keepOpen) onClose();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}