import {
  DEFAULT_QUOTA_FETCH_PROVIDERS,
  type QuotaFetchProvidersConfig,
} from "@session-hub/core";
import * as vscode from "vscode";

export function readQuotaFetchConfig(): QuotaFetchProvidersConfig {
  const cfg = vscode.workspace.getConfiguration("sessionHub");
  return {
    enabled: cfg.get<boolean>("quotaFetch.enabled", DEFAULT_QUOTA_FETCH_PROVIDERS.enabled),
    cursor: cfg.get<boolean>("quotaFetch.cursor", DEFAULT_QUOTA_FETCH_PROVIDERS.cursor),
    claude: cfg.get<boolean>("quotaFetch.claude", DEFAULT_QUOTA_FETCH_PROVIDERS.claude),
    codex: cfg.get<boolean>("quotaFetch.codex", DEFAULT_QUOTA_FETCH_PROVIDERS.codex),
    antigravity: cfg.get<boolean>(
      "quotaFetch.antigravity",
      DEFAULT_QUOTA_FETCH_PROVIDERS.antigravity,
    ),
    grok: cfg.get<boolean>("quotaFetch.grok", DEFAULT_QUOTA_FETCH_PROVIDERS.grok),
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