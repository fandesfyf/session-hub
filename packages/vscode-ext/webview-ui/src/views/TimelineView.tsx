import { useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import { ProviderGlyph } from "../components/icons.js";
import { t } from "../lib/i18n.js";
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
      <p className="view-lead muted">{t("timeline.lead")}</p>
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
          placeholder={t("timeline.placeholder")}
        />
        <button type="submit" className="btn btn-sm primary" disabled={loading}>
          {t("timeline.query")}
        </button>
      </form>
      {loading ? <p className="muted">{t("timeline.loading")}</p> : null}
      <ul className="timeline-list">
        {entries.map((e) => (
          <li key={e.session_id + e.last_modified}>
            <button type="button" className="timeline-row" onClick={() => onOpenSession(e.session_id)}>
              <ProviderGlyph provider={e.provider} size={12} />
              <span className="timeline-title">{e.title}</span>
              <span className="tabular muted">{t("timeline.times", { n: e.change_count })}</span>
              <span className="tabular muted">{timeAgo(e.last_modified)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}