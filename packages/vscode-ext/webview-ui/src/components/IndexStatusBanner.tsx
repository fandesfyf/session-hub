import type { IndexStatusPayload } from "../types.js";

export function IndexStatusBanner({
  status,
  dismissed,
  onDismiss,
}: {
  status: IndexStatusPayload;
  dismissed: boolean;
  onDismiss: () => void;
}) {
  if (status.state === "idle") {
    return null;
  }
  if (status.state === "paused" && status.pauseReason !== "high_load") {
    return null;
  }
  if (status.state === "paused" && dismissed) {
    return null;
  }

  const scanning = status.state === "scanning";
  const progress =
    status.total > 0 ? Math.min(100, Math.round((status.scanned / status.total) * 100)) : 0;
  const label = scanning
    ? `正在索引… ${status.scanned.toLocaleString()} / ${status.total.toLocaleString()}`
    : `索引已暂停（负载较高）· ${status.scanned.toLocaleString()} / ${status.total.toLocaleString()}`;

  return (
    <div
      className={`index-status-banner ${scanning ? "scanning" : "paused"}`}
      role="status"
      aria-live="polite"
    >
      <div className="index-status-row">
        {scanning ? <span className="index-status-spinner" aria-hidden /> : null}
        <span className="index-status-text">{label}</span>
        {!scanning ? (
          <button type="button" className="index-status-dismiss" onClick={onDismiss} title="收起">
            ×
          </button>
        ) : null}
      </div>
      {scanning && status.total > 0 ? (
        <div className="index-status-track" aria-hidden>
          <div className="index-status-fill" style={{ width: `${progress}%` }} />
        </div>
      ) : null}
    </div>
  );
}