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
  return (
    <div className="setup-view view-page">
      <div className="inline-toolbar">
        <button
          type="button"
          className="btn btn-sm primary"
          onClick={() => send({ type: "setup/install-all", requestId: nextRequestId() })}
        >
          全部一键安装
        </button>
        <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={loading}>
          {loading ? "刷新中…" : "刷新状态"}
        </button>
      </div>

      {!status ? (
        <p className="muted">正在读取 MCP / Skill 安装状态…</p>
      ) : (
        <div className="setup-cards">
          {(["cursor", "claude", "codex"] as const).map((target) => (
            <SetupCard key={target} target={target} data={status[target]} send={send} />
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
}: {
  target: SetupInstallTarget;
  data: SetupTargetStatus;
  send: BridgeSend;
}) {
  return (
    <article className="setup-card">
      <h2 className="setup-card-title">{TARGET_LABELS[target]}</h2>
      <SetupStatusRow
        label="MCP"
        installed={data.mcpInstalled}
        path={data.mcpPath}
        onInstall={() =>
          send({ type: "setup/install-mcp", requestId: nextRequestId(), target })
        }
        installLabel={data.mcpInstalled ? "更新 MCP" : "安装 MCP"}
      />
      <SetupStatusRow
        label="Agent Skill"
        installed={data.skillInstalled}
        path={data.skillPath}
        onInstall={() =>
          send({ type: "setup/install-skill", requestId: nextRequestId(), target })
        }
        installLabel={data.skillInstalled ? "更新 Skill" : "安装 Skill"}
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
}: {
  label: string;
  installed: boolean;
  path: string;
  onInstall: () => void;
  installLabel: string;
}) {
  return (
    <div className="setup-row">
      <span className="setup-label">
        <span className={`status-dot ${installed ? "on" : ""}`} />
        {label}
      </span>
      <code className="setup-path">{path}</code>
      <button type="button" className="btn btn-sm" onClick={onInstall}>
        {installLabel}
      </button>
    </div>
  );
}