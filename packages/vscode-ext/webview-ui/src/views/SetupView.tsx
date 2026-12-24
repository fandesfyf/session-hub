import { useEffect, useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import type { SetupInstallTarget, SetupStatusPayload, SetupTargetStatus } from "../types.js";

const TARGET_LABELS: Record<SetupInstallTarget, string> = {
  cursor: "Cursor (Grok Build)",
  claude: "Claude Desktop",
  codex: "Codex",
};

export function SetupView({
  status,
  loading,
  send,
  onRefresh,
}: {
  status: SetupStatusPayload | null;
  loading: boolean;
  send: BridgeSend;
  onRefresh: () => void;
}) {
  const [installing, setInstalling] = useState<string | null>(null);

  useEffect(() => {
    if (status) {
      setInstalling(null);
    }
  }, [status]);

  const wrapInstall =
    (key: string, fn: () => void) => () => {
      setInstalling(key);
      fn();
    };

  return (
    <div className="setup-view view-page">
      <div className="inline-toolbar">
        <button
          type="button"
          className="btn btn-sm primary"
          onClick={wrapInstall("all", () =>
            send({ type: "setup/install-all", requestId: nextRequestId() }),
          )}
          disabled={installing !== null}
        >
          {installing === "all" ? "安装中…" : "全部一键安装"}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setInstalling(null);
            onRefresh();
          }}
          disabled={loading}
        >
          {loading ? "刷新中…" : "刷新状态"}
        </button>
      </div>

      {!status ? (
        <p className="muted">正在读取 MCP / Skill 安装状态…</p>
      ) : (
        <div className="setup-cards">
          {(["cursor", "claude", "codex"] as const).map((target) => (
            <SetupCard
              key={target}
              target={target}
              data={status[target]}
              send={send}
              installing={installing}
              onInstallStart={(key) => setInstalling(key)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SetupCard({
  target,
  data,
  send,
  installing,
  onInstallStart,
}: {
  target: SetupInstallTarget;
  data: SetupTargetStatus;
  send: BridgeSend;
  installing: string | null;
  onInstallStart: (key: string) => void;
}) {
  return (
    <article className="setup-card">
      <h2 className="setup-card-title">{TARGET_LABELS[target]}</h2>
      <SetupStatusRow
        label="MCP"
        installed={data.mcpInstalled}
        path={data.mcpPath}
        onInstall={() => {
          onInstallStart(`mcp-${target}`);
          send({ type: "setup/install-mcp", requestId: nextRequestId(), target });
        }}
        installLabel={data.mcpInstalled ? "更新 MCP" : "安装 MCP"}
        busy={installing === `mcp-${target}`}
      />
      <SetupStatusRow
        label="Agent Skill"
        installed={data.skillInstalled}
        path={data.skillPath}
        onInstall={() => {
          onInstallStart(`skill-${target}`);
          send({ type: "setup/install-skill", requestId: nextRequestId(), target });
        }}
        installLabel={data.skillInstalled ? "更新 Skill" : "安装 Skill"}
        busy={installing === `skill-${target}`}
      />
    </article>
  );
}

function SetupStatusRow({
  label,
  installed,
  path,
  onInstall,
  installLabel,
  busy,
}: {
  label: string;
  installed: boolean;
  path: string;
  onInstall: () => void;
  installLabel: string;
  busy?: boolean;
}) {
  return (
    <div className="setup-row">
      <span className="setup-label">
        <span className={`status-dot ${installed ? "on" : ""}`} />
        {label}
      </span>
      <code className="setup-path">{path}</code>
      <button type="button" className="btn btn-sm" onClick={onInstall} disabled={busy}>
        {busy ? "处理中…" : installLabel}
      </button>
    </div>
  );
}