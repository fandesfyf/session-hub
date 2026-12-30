import { t } from "../lib/i18n.js";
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
  const countText =
    status.total > 0
      ? `${status.scanned.toLocaleString()}/${status.total.toLocaleString()}`
      : status.scanned.toLocaleString();
  const title = scanning
  ? t("index.scanning", {
      count: countText,
      progress: status.total > 0 ? ` (${progress}%)` : "",
    })
  : t("index.paused", { count: countText });

  const radius = 5.5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress / 100);

  return (
    <div
      className={`index-status-banner ${scanning ? "scanning" : "paused"}`}
      role="status"
      aria-live="polite"
      title={title}
    >
      <svg
        className={`index-status-ring${scanning && status.total <= 0 ? " spin" : ""}`}
        width="14"
        height="14"
        viewBox="0 0 14 14"
        aria-hidden
      >
        <circle className="index-status-ring-track" cx="7" cy="7" r={radius} />
        <circle
          className="index-status-ring-fill"
          cx="7"
          cy="7"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={status.total > 0 ? dashOffset : circumference * 0.72}
        />
      </svg>
      <span className="index-status-text">{countText}</span>
      {!scanning ? (
        <button
          type="button"
          className="index-status-dismiss"
          onClick={onDismiss}
          title={t("index.dismiss")}
        >
          ×
        </button>
      ) : null}
    </div>
  );
}