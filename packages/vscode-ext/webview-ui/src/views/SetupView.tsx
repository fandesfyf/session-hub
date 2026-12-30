import { useEffect, useState } from "react";
import type { BridgeSend } from "../app-state.js";
import { nextRequestId } from "../bridge.js";
import type { SetupInstallTarget, SetupStatusPayload, SetupTargetStatus } from "../types.js";
import { t } from "../lib/i18n.js";
import { formatVersionDisplay } from "../lib/version-display.js";

const TARGET_LABELS: Record<SetupInstallTarget, string> = {
  cursor: "Cursor (Grok Build)",
  claude: "Claude Desktop",
  codex: "Codex",
};

export type QuotaSettingsPayload = {
  enabled: boolean;
  cursor: boolean;
  claude: boolean;
  codex: boolean;
  antigravity: boolean;
  grok: boolean;
};

const QUOTA_ROWS: Array<{ key: keyof Omit<QuotaSettingsPayload, "enabled">; label: string }> =
  [
    { key: "cursor", label: "Cursor" },
    { key: "claude", label: "Claude Code" },
    { key: "codex", label: "Codex" },
    { key: "antigravity", label: "Antigravity" },
    { key: "grok", label: "Grok" },
  ];

export function SetupView({
  status,
  loading,
  quotaSettings,
  send,
  onRefresh,
}: {
  status: SetupStatusPayload | null;
  loading: boolean;
  quotaSettings: QuotaSettingsPayload | null;
  send: BridgeSend;
  onRefresh: () => void;
}) {
  const [installing, setInstalling] = useState<string | null>(null);

  useEffect(() => {
    send({ type: "settings/quota/fetch", requestId: nextRequestId() });
  }, [send]);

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

  const patchQuota = (patch: Partial<QuotaSettingsPayload>) => {
    send({
      type: "settings/quota/update",
      requestId: nextRequestId(),
      patch,
    });
  };

  const qs = quotaSettings;

  const versionInfo = status?.versionInfo;

  return (
    <div className="setup-view view-page">
      <section className="setup-section setup-group">
        <h2 className="setup-section-title">{t("setup.quotaTitle")}</h2>
        <p className="muted setup-section-desc">{t("setup.quotaDesc")}</p>
        {!qs ? (
          <p className="muted">{t("setup.readingSettings")}</p>
        ) : (
          <div className="setup-quota-toggles">
            <QuotaToggle
              label={t("setup.quotaEnable")}
              checked={qs.enabled}
              onChange={(enabled) => patchQuota({ enabled })}
            />
            {QUOTA_ROWS.map((row) => (
              <QuotaToggle
                key={row.key}
                label={row.label}
                checked={qs[row.key]}
                disabled={!qs.enabled}
                onChange={(v) => patchQuota({ [row.key]: v })}
              />
            ))}
          </div>
        )}
      </section>

      <section className="setup-section setup-group">
        <div className="setup-group-header">
          <div>
            <h2 className="setup-section-title">{t("setup.integrationsTitle")}</h2>
            <p className="muted setup-section-desc">{t("setup.integrationsDesc")}</p>
          </div>
          <div className="inline-toolbar">
            <button
              type="button"
              className="btn btn-sm primary"
              onClick={wrapInstall("all", () =>
                send({ type: "setup/install-all", requestId: nextRequestId() }),
              )}
              disabled={installing !== null}
            >
              {installing === "all" ? t("setup.installing") : t("setup.installAll")}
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
              {loading ? t("setup.refreshing") : t("setup.refreshStatus")}
            </button>
          </div>
        </div>

        {!status ? (
          <p className="muted">{t("setup.readingIntegrations")}</p>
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
      </section>

      <section className="setup-section setup-group">
        <div>
          <h2 className="setup-section-title">{t("setup.serviceTitle")}</h2>
          <p className="muted setup-section-desc">{t("setup.serviceDesc")}</p>
        </div>
        <div className="setup-actions" style={{ flexWrap: "wrap", marginTop: 8 }}>
          <button
            type="button"
            className="btn btn-sm"
            title={t("setup.daemonRestartTip")}
            onClick={() => {
              setInstalling("daemon-restart");
              send({ type: "daemon/restart", requestId: nextRequestId() });
              window.setTimeout(() => {
                setInstalling((cur) => (cur === "daemon-restart" ? null : cur));
              }, 6_000);
            }}
            disabled={installing === "daemon-restart"}
          >
            {installing === "daemon-restart"
              ? t("setup.daemonRestarting")
              : t("setup.daemonRestart")}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            title={t("setup.daemonUpdateTip")}
            onClick={() => {
              setInstalling("daemon-update");
              send({ type: "daemon/update", requestId: nextRequestId() });
              window.setTimeout(() => {
                setInstalling((cur) => (cur === "daemon-update" ? null : cur));
              }, 10_000);
            }}
            disabled={installing === "daemon-update"}
          >
            {installing === "daemon-update"
              ? t("setup.daemonUpdating")
              : t("setup.daemonUpdate")}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            title={t("setup.daemonUninstallTip")}
            onClick={() => {
              setInstalling("daemon-uninstall");
              send({ type: "daemon/uninstall", requestId: nextRequestId() });
              window.setTimeout(() => {
                setInstalling((cur) => (cur === "daemon-uninstall" ? null : cur));
              }, 8_000);
            }}
            disabled={installing === "daemon-uninstall"}
          >
            {installing === "daemon-uninstall"
              ? t("setup.daemonUninstalling")
              : t("setup.daemonUninstall")}
          </button>
        </div>
        <div className="setup-version-card" style={{ marginTop: 10, gap: 4 }}>
          <span className="setup-guide-heading">{t("setup.serviceBoundaryTitle")}</span>
          <span className="setup-guide-note">• {t("setup.serviceBoundary1")}</span>
          <span className="setup-guide-note">• {t("setup.serviceBoundary2")}</span>
          <span className="setup-guide-note">• {t("setup.serviceBoundary3")}</span>
        </div>
      </section>

      <section className="setup-section setup-group">
        <details>
          <summary
            className="setup-section-title"
            style={{ cursor: "pointer", userSelect: "none", listStylePosition: "inside" }}
          >
            {t("setup.guideTitle")}
          </summary>
          <p className="muted setup-section-desc" style={{ marginTop: 8 }}>
            {t("setup.guideDesc")}
          </p>
          <div className="setup-version-card setup-guide-list">
          <div className="setup-guide-block">
            <span className="setup-guide-heading">{t("setup.guideSkillsLabel")}</span>
            <div className="setup-guide-skill">
              <span className="setup-guide-skill-name">session-hub</span>
              <span className="setup-guide-skill-desc">{t("setup.skillDescHub")}</span>
            </div>
            <div className="setup-guide-skill">
              <span className="setup-guide-skill-name">session-handoff</span>
              <span className="setup-guide-skill-desc">{t("setup.skillDescHandoff")}</span>
            </div>
          </div>

          <div className="setup-guide-block">
            <span className="setup-guide-heading">{t("setup.guideMcpReadLabel")}</span>
            <div className="setup-guide-chips">
              {[
                "list_recent_sessions",
                "search_sessions",
                "get_context",
                "get_session",
                "grep_sessions",
                "get_session_changes",
                "get_file_sessions",
              ].map((tool) => (
                <code key={tool} className="setup-guide-chip">
                  {tool}
                </code>
              ))}
            </div>
          </div>

          <div className="setup-guide-block">
            <span className="setup-guide-heading">{t("setup.guideMcpFilterLabel")}</span>
            <div className="setup-guide-chips">
              {["model", "tool_name", "since", "until", "has_error"].map((f) => (
                <code key={f} className="setup-guide-chip">
                  {f}
                </code>
              ))}
            </div>
          </div>

          <div className="setup-guide-block">
            <span className="setup-guide-heading">{t("setup.guideMcpWriteLabel")}</span>
            <div className="setup-guide-chips">
              <code className="setup-guide-chip accent">export_session_markdown</code>
              {["rename_session", "pin_session", "hide_session"].map((tool) => (
                <code key={tool} className="setup-guide-chip">
                  {tool}
                </code>
              ))}
            </div>
            <span className="setup-guide-note">{t("setup.guideMcpWriteNote")}</span>
          </div>

          <div className="setup-guide-block">
            <span className="setup-guide-heading">{t("setup.guideResLabel")}</span>
            <div className="setup-guide-chips">
              {[
                "session://recent",
                "session://{id}/changes",
                "resume-last-task",
                "weekly-summary",
              ].map((item) => (
                <code key={item} className="setup-guide-chip accent">
                  {item}
                </code>
              ))}
            </div>
          </div>
        </div>
        </details>
      </section>

      <div
        className="setup-footer-meta"
        style={{
          marginTop: 14,
          paddingTop: 12,
          borderTop: "1px solid var(--sh-border)",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <section className="setup-section setup-version-section" style={{ margin: 0 }}>
          <h2 className="setup-section-title">{t("setup.versionTitle")}</h2>
          <div className="setup-version-card">
            <div className="setup-version-row">
              <span className="setup-version-label">{t("setup.versionExtension")}</span>
              <span className="setup-version-value">
                {versionInfo
                  ? formatVersionDisplay(versionInfo.extension)
                  : "…"}
              </span>
            </div>
            <div className="setup-version-row">
              <span className="setup-version-label">{t("setup.versionDaemon")}</span>
              <span className="setup-version-value">
                {!versionInfo
                  ? "…"
                  : versionInfo.daemonConnected && versionInfo.daemon
                    ? formatVersionDisplay(versionInfo.daemon)
                    : t("setup.versionDisconnected")}
              </span>
            </div>
            {versionInfo?.shubChannel ? (
              <div className="setup-version-row" style={{ flexWrap: "wrap", gap: 6 }}>
                <span className="setup-version-label">{t("setup.shubSourceLabel")}</span>
                <span className="setup-version-value" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span>{t(`setup.shubChannel.${versionInfo.shubChannel.channel}`)}</span>
                  <code className="setup-path" style={{ maxWidth: 320 }}>
                    {versionInfo.shubChannel.activePath || "—"}
                  </code>
                </span>
              </div>
            ) : null}
            {versionInfo?.mismatch && versionInfo.daemon ? (
              <p className="setup-version-mismatch muted">
                {versionInfo.extension.version !== versionInfo.daemon.version
                  ? t("setup.versionDiffVer", {
                      ext: versionInfo.extension.version,
                      daemon: versionInfo.daemon.version,
                    })
                  : t("setup.versionDiffCommit", {
                      ext: versionInfo.extension.commit ?? "?",
                      daemon: versionInfo.daemon.commit ?? "?",
                    })}
                {" — "}
                {t("setup.versionMismatch")}
              </p>
            ) : null}
            {versionInfo?.shubChannel ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                <div className="setup-actions" style={{ flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={
                      !versionInfo.shubChannel.devAvailable ||
                      versionInfo.shubChannel.channel === "dev"
                    }
                    title={
                      versionInfo.shubChannel.devAvailable
                        ? versionInfo.shubChannel.devPath
                        : t("setup.shubNoDev")
                    }
                    onClick={() =>
                      send({
                        type: "setup/switch-shub",
                        requestId: nextRequestId(),
                        mode: "dev",
                      })
                    }
                  >
                    {t("setup.shubSwitchDev")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={
                      !versionInfo.shubChannel.releaseAvailable ||
                      versionInfo.shubChannel.channel === "release"
                    }
                    title={
                      versionInfo.shubChannel.releaseAvailable
                        ? versionInfo.shubChannel.releasePath
                        : t("setup.shubNoRelease")
                    }
                    onClick={() =>
                      send({
                        type: "setup/switch-shub",
                        requestId: nextRequestId(),
                        mode: "release",
                      })
                    }
                  >
                    {t("setup.shubSwitchRelease")}
                  </button>
                  {versionInfo.shubChannel.configuredPath ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        send({
                          type: "setup/switch-shub",
                          requestId: nextRequestId(),
                          mode: "auto",
                        })
                      }
                    >
                      {t("setup.shubSwitchAuto")}
                    </button>
                  ) : null}
                </div>
                <span className="muted" style={{ fontSize: 11.5 }}>
                  {t("setup.shubSwitchHint")}
                </span>
                {!versionInfo.shubChannel.releaseAvailable ? (
                  <span className="muted" style={{ fontSize: 11.5 }}>
                    {t("setup.shubNoReleaseHint")}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        <section className="setup-section" style={{ margin: 0 }}>
          <h2 className="setup-section-title">{t("setup.linksTitle")}</h2>
          <div className="setup-actions" style={{ flexWrap: "wrap" }}>
            <a
              href="https://github.com/fandesfyf/session-hub"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm"
              style={{ textDecoration: "none" }}
            >
              {t("setup.linkGithub")}
            </a>
            <a
              href="https://fandesfyf.github.io/session-hub/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm"
              style={{ textDecoration: "none" }}
            >
              {t("setup.linkDocs")}
            </a>
            <a
              href="https://github.com/fandesfyf/session-hub/blob/main/CHANGELOG.md"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm"
              style={{ textDecoration: "none" }}
            >
              {t("setup.linkChangelog")}
            </a>
            <a
              href="https://github.com/fandesfyf/session-hub/releases/latest"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm"
              style={{ textDecoration: "none" }}
            >
              {t("setup.linkReleases")}
            </a>
            <a
              href="https://github.com/fandesfyf/session-hub/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm"
              style={{ textDecoration: "none" }}
            >
              {t("setup.linkIssues")}
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}

function QuotaToggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="setup-quota-row">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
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
  const skills = data.skills ?? [
    { id: "session-hub" as const, installed: data.skillInstalled, path: data.skillPath },
    { id: "session-handoff" as const, installed: false, path: "" },
  ];
  const enabledCount = skills.filter((s) => s.installed).length;
  const skillDesc = (id: "session-hub" | "session-handoff") =>
    id === "session-hub" ? t("setup.skillDescHub") : t("setup.skillDescHandoff");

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
        installLabel={data.mcpInstalled ? t("setup.updateMcp") : t("setup.installMcp")}
        onRemove={
          data.mcpInstalled
            ? () => {
                onInstallStart(`mcp-rm-${target}`);
                send({ type: "setup/remove-mcp", requestId: nextRequestId(), target });
              }
            : undefined
        }
        removeLabel={t("setup.mcpRemove")}
        busy={installing === `mcp-${target}` || installing === `mcp-rm-${target}`}
      />
      <SetupStatusRow
        label="Agent Skill"
        installed={data.skillInstalled}
        path={data.skillPath}
        onInstall={() => {
          onInstallStart(`skill-${target}`);
          send({ type: "setup/install-skill", requestId: nextRequestId(), target });
        }}
        installLabel={
          data.skillInstalled ? t("setup.updateSkillBtn") : t("setup.installSkillBtn")
        }
        busy={installing === `skill-${target}`}
      />
      <details
        style={{
          marginTop: 6,
          paddingTop: 6,
          borderTop: "1px dashed var(--sh-border)",
        }}
      >
        <summary
          className="muted"
          style={{ cursor: "pointer", fontSize: 12, userSelect: "none" }}
        >
          {t("setup.skillDetails", { enabled: enabledCount, total: skills.length })}
        </summary>
        <div
          style={{
            marginTop: 8,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {skills.map((skill) => {
            const busyKey = `skill-${target}-${skill.id}`;
            const isBusy = installing === busyKey;
            const toggleSkill = (enable: boolean) => {
              onInstallStart(busyKey);
              if (enable) {
                send({
                  type: "setup/install-skill",
                  requestId: nextRequestId(),
                  target,
                  skillId: skill.id,
                });
              } else {
                send({
                  type: "setup/remove-skill",
                  requestId: nextRequestId(),
                  target,
                  skillId: skill.id,
                });
              }
            };
            return (
              <div
                key={skill.id}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "6px 8px",
                  borderRadius: 6,
                  background: "var(--sh-surface-2, rgba(255,255,255,0.03))",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span className={`status-dot ${skill.installed ? "on" : ""}`} />
                    <code style={{ fontSize: 12, fontWeight: 600 }}>{skill.id}</code>
                  </div>
                  <div
                    className="muted"
                    style={{ fontSize: 11.5, lineHeight: 1.45, marginTop: 3 }}
                  >
                    {skillDesc(skill.id)}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  <input
                    type="checkbox"
                    checked={skill.installed}
                    disabled={isBusy}
                    aria-label={`${TARGET_LABELS[target]} ${skill.id}`}
                    onChange={(e) => toggleSkill(e.target.checked)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={isBusy}
                    onClick={() => toggleSkill(!skill.installed)}
                  >
                    {isBusy
                      ? "…"
                      : skill.installed
                        ? t("setup.skillDisable")
                        : t("setup.skillEnable")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </details>
    </article>
  );
}

function SetupStatusRow({
  label,
  installed,
  path,
  onInstall,
  installLabel,
  onRemove,
  removeLabel,
  busy,
}: {
  label: string;
  installed: boolean;
  path: string;
  onInstall: () => void;
  installLabel: string;
  onRemove?: () => void;
  removeLabel?: string;
  busy?: boolean;
}) {
  return (
    <div className="setup-row">
      <span className="setup-label">
        <span className={`status-dot ${installed ? "on" : ""}`} />
        {label}
      </span>
      <code className="setup-path">{path}</code>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
        <button type="button" className="btn btn-sm" onClick={onInstall} disabled={busy}>
          {busy ? t("setup.busy") : installLabel}
        </button>
        {onRemove ? (
          <button type="button" className="btn btn-sm" onClick={onRemove} disabled={busy}>
            {removeLabel ?? t("setup.mcpRemove")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
