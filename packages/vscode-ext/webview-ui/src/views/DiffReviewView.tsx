import { useEffect, useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import { parseUnifiedDiff, type DiffLine } from "../lib/diff.js";
import { t } from "../lib/i18n.js";
import type { FileChangeDiff, FileChangeSummary, SessionId } from "../types.js";
import { isFileChangeDiff } from "../types-guards.js";

export function DiffReviewView({
  onBack,
  sessionId,
  send,
  changesPayload,
  onSelectSession,
}: {
  onBack?: () => void;
  sessionId: SessionId | null;
  send: BridgeSend;
  changesPayload: {
    session_id: SessionId;
    files: Array<FileChangeSummary | FileChangeDiff>;
    truncated?: boolean;
    format?: "summary" | "diff";
  } | null;
  onSelectSession: (id: SessionId) => void;
}) {
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"unified" | "split">("unified");
  const [fileList, setFileList] = useState<FileChangeSummary[]>([]);
  const [diffByFile, setDiffByFile] = useState<Record<string, string>>({});

  useEffect(() => {
    setSelectedFile(null);
    setFileList([]);
    setDiffByFile({});
    if (sessionId) {
      send({
        type: "changes/load",
        requestId: nextRequestId(),
        sessionId,
        format: "summary",
      });
    }
  }, [sessionId, send]);

  useEffect(() => {
    if (!changesPayload) {
      return;
    }
    if (changesPayload.format === "summary" || changesPayload.files.every((f) => !isFileChangeDiff(f))) {
      setFileList(
        changesPayload.files.map((f) => {
          if (isFileChangeDiff(f)) {
            const { diff: _d, truncated: _t, ...rest } = f;
            return rest;
          }
          return f;
        }),
      );
      const first = changesPayload.files[0];
      if (first && !selectedFile) {
        setSelectedFile(first.file_path);
      }
      return;
    }
    for (const f of changesPayload.files) {
      if (isFileChangeDiff(f) && f.diff) {
        setDiffByFile((prev) => ({ ...prev, [f.file_path]: f.diff }));
      }
    }
  }, [changesPayload, selectedFile]);

  useEffect(() => {
    if (!sessionId || !selectedFile) {
      return;
    }
    if (diffByFile[selectedFile]) {
      return;
    }
    send({
      type: "changes/load",
      requestId: nextRequestId(),
      sessionId,
      format: "diff",
      file: selectedFile,
    });
  }, [sessionId, selectedFile, send, diffByFile]);

  const files = fileList;
  const current = files.find((f) => f.file_path === selectedFile);
  const diffText = selectedFile ? diffByFile[selectedFile] ?? "" : "";

  if (!sessionId) {
    return (
      <div className="view-empty">
        <p>{t("diff.needSession")}</p>
        <SessionIdPicker initial={sessionId} onPick={onSelectSession} />
      </div>
    );
  }

  return (
    <div className="diff-view view-page">
      {onBack ? (
        <button type="button" className="view-back-link" onClick={onBack}>
          {t("diff.back")}
        </button>
      ) : null}
      <div className="diff-toolbar">
        <span className="badge">{sessionId}</span>
        {changesPayload?.truncated ? (
          <span className="badge warn">{t("diff.truncatedBadge")}</span>
        ) : null}
        <DiffViewToggle viewMode={viewMode} onChange={setViewMode} />
        {current ? (
          <DiffApplyButtons
            onApply={() => postApply(send, sessionId, current, "apply")}
            onUndo={() => postApply(send, sessionId, current, "undo")}
          />
        ) : null}
      </div>

      <div className="diff-layout">
        <ul className="file-list">
          {files.map((f) => (
            <li key={f.file_path}>
              <button
                type="button"
                className={selectedFile === f.file_path ? "file-row active" : "file-row"}
                onClick={() => setSelectedFile(f.file_path)}
              >
                <span className="file-name">{f.file_path}</span>
                <span className="file-stats">
                  <span className="add">+{f.additions}</span>
                  <span className="del">-{f.deletions}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="diff-pane">
          {!selectedFile ? (
            <p className="muted">{t("diff.selectFile")}</p>
          ) : diffText ? (
            viewMode === "unified" ? (
              <UnifiedDiff lines={parseUnifiedDiff(diffText)} />
            ) : (
              <SplitDiff lines={parseUnifiedDiff(diffText)} />
            )
          ) : (
            <p className="muted">{t("diff.noDiff")}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function SessionIdPicker({
  initial,
  onPick,
}: {
  initial?: SessionId | null;
  onPick: (id: SessionId) => void;
}) {
  const [value, setValue] = useState(initial ?? "");
  return (
    <span className="form-row">
      <input className="input" value={value} onChange={(e) => setValue(e.target.value)} />
      <button
        type="button"
        className="btn"
        onClick={() => onPick(value as SessionId)}
      >
        {t("diff.load")}
      </button>
    </span>
  );
}

function postApply(
  send: BridgeSend,
  sessionId: SessionId,
  file: FileChangeSummary,
  action: "apply" | "undo" | "reapply",
) {
  send({
    type: "apply/preview",
    requestId: nextRequestId(),
    sessionId,
    turnIndex: file.turn_index,
    filePath: file.file_path,
    action,
  });
}

function UnifiedDiff({ lines }: { lines: DiffLine[] }) {
  return (
    <pre className="diff-unified">
      {lines.map((line, i) => (
        <div
          key={i}
          className={`diff-line ${line.type}`}
        >
          <span className="diff-gutter">
            {line.oldNum ?? ""} {line.newNum ?? ""}
          </span>
          <span className="diff-text">{line.text}</span>
        </div>
      ))}
    </pre>
  );
}

function SplitDiff({ lines }: { lines: DiffLine[] }) {
  return (
    <div className="diff-split">
      <div className="split-col">
        <span className="col-title">{t("diff.colOld")}</span>
        {lines.map((line, i) =>
          line.type === "add" ? (
            <div key={i} className="diff-line ctx">
              &nbsp;
            </div>
          ) : (
            <div key={i} className={`diff-line ${line.type}`}>
              {line.text}
            </div>
          ),
        )}
      </div>
      <div className="split-col">
        <span className="col-title">{t("diff.colNew")}</span>
        {lines.map((line, i) =>
          line.type === "del" ? (
            <div key={i} className="diff-line ctx">
              &nbsp;
            </div>
          ) : (
            <div key={i} className={`diff-line ${line.type}`}>
              {line.text}
            </div>
          ),
        )}
      </div>
    </div>
  );
}

function DiffViewToggle({
  viewMode,
  onChange,
}: {
  viewMode: "unified" | "split";
  onChange: (m: "unified" | "split") => void;
}) {
  return (
    <div className="segmented">
      <button
        type="button"
        className={viewMode === "unified" ? "seg active" : "seg"}
        onClick={() => onChange("unified")}
      >
        Unified
      </button>
      <button
        type="button"
        className={viewMode === "split" ? "seg active" : "seg"}
        onClick={() => onChange("split")}
      >
        Split
      </button>
    </div>
  );
}

function DiffApplyButtons({ onApply, onUndo }: { onApply: () => void; onUndo: () => void }) {
  return (
    <>
      <button type="button" className="btn primary" onClick={onApply}>
        Apply
      </button>
      <button type="button" className="btn" onClick={onUndo}>
        Undo
      </button>
    </>
  );
}