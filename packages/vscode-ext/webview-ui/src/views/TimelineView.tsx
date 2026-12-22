import { useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import { ProviderGlyph } from "../components/icons.js";
import { timeAgo } from "../lib/time-ago.js";
import type { FileTimelineEntry, SessionId } from "../types.js";

export function TimelineView({
  entries,
  fileQuery,
  loading,
  send,
  onOpenSession,
  onQueryStart,
}: {
  entries: FileTimelineEntry[];
  fileQuery: string;
  loading: boolean;
  send: BridgeSend;
  onOpenSession: (id: SessionId) => void;
  onQueryStart?: () => void;
}) {
  const [file, setFile] = useState(fileQuery || "");

  return (
    <div className="timeline-view view-page">
      <p className="view-lead muted">查看改过某个文件的所有会话（跟随编辑器文件由宿主填入路径）。</p>
      <form
        className="timeline-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = file.trim();
          if (f.length < 3) return;
          onQueryStart?.();
          send({ type: "timeline/open", requestId: nextRequestId(), file: f });
        }}
      >
        <input
          className="input"
          value={file}
          onChange={(e) => setFile(e.target.value)}
          placeholder="文件路径，如 src/App.tsx"
        />
        <button type="submit" className="btn btn-sm primary" disabled={loading}>
          查询
        </button>
      </form>
      {loading ? <p className="muted">加载中…</p> : null}
      <ul className="timeline-list">
        {entries.map((e) => (
          <li key={e.session_id + e.last_modified}>
            <button type="button" className="timeline-row" onClick={() => onOpenSession(e.session_id)}>
              <ProviderGlyph provider={e.provider} size={12} />
              <span className="timeline-title">{e.title}</span>
              <span className="tabular muted">{e.change_count} 次</span>
              <span className="tabular muted">{timeAgo(e.last_modified)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}