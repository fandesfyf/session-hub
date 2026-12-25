import * as vscode from "vscode";

export type QuotaFetchProvidersConfig = {
  enabled: boolean;
  cursor: boolean;
  claude: boolean;
  codex: boolean;
  antigravity: boolean;
  grok: boolean;
};

const DEFAULT_QUOTA_FETCH: QuotaFetchProvidersConfig = {
  enabled: true,
  cursor: true,
  claude: true,
  codex: true,
  antigravity: true,
  grok: true,
};

export function readQuotaFetchConfig(): QuotaFetchProvidersConfig {
  const cfg = vscode.workspace.getConfiguration("sessionHub");
  return {
    enabled: cfg.get<boolean>("quotaFetch.enabled", DEFAULT_QUOTA_FETCH.enabled),
    cursor: cfg.get<boolean>("quotaFetch.cursor", DEFAULT_QUOTA_FETCH.cursor),
    claude: cfg.get<boolean>("quotaFetch.claude", DEFAULT_QUOTA_FETCH.claude),
    codex: cfg.get<boolean>("quotaFetch.codex", DEFAULT_QUOTA_FETCH.codex),
    antigravity: cfg.get<boolean>(
      "quotaFetch.antigravity",
      DEFAULT_QUOTA_FETCH.antigravity,
    ),
    grok: cfg.get<boolean>("quotaFetch.grok", DEFAULT_QUOTA_FETCH.grok),
  };
}

export async function updateQuotaFetchConfig(
  patch: Partial<QuotaFetchProvidersConfig>,
): Promise<QuotaFetchProvidersConfig> {
  const cfg = vscode.workspace.getConfiguration("sessionHub");
  const entries: Array<[keyof QuotaFetchProvidersConfig, string]> = [
    ["enabled", "quotaFetch.enabled"],
    ["cursor", "quotaFetch.cursor"],
    ["claude", "quotaFetch.claude"],
    ["codex", "quotaFetch.codex"],
    ["antigravity", "quotaFetch.antigravity"],
    ["grok", "quotaFetch.grok"],
  ];
  for (const [field, key] of entries) {
    if (patch[field] !== undefined) {
      await cfg.update(key, patch[field], vscode.ConfigurationTarget.Global);
    }
  }
  return readQuotaFetchConfig();
}