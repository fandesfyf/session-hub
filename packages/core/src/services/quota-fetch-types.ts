import type { PrimaryProviderId } from "../types.js";

export type QuotaProviderStatus =
  | "ok"
  | "not_logged_in"
  | "error"
  | "disabled"
  | "unsupported";

export type QuotaFetchReason =
  | "missing_credentials"
  | "encrypted_credentials"
  | "http_error"
  | "timeout"
  | "parse_error"
  | "disabled"
  | "unsupported"
  | "network_error"
  | "custom_provider";

export interface QuotaWindowSnapshot {
  id: string;
  label: string;
  usedPct?: number;
  remainingPct?: number;
  resetsAt?: string;
  windowMinutes?: number;
}

export interface ProviderQuotaResult {
  provider: PrimaryProviderId;
  planLabel?: string;
  status: QuotaProviderStatus;
  reason?: QuotaFetchReason;
  windows: QuotaWindowSnapshot[];
  message?: string;
  recordedAt: string;
}

export interface QuotaFetchProvidersConfig {
  enabled: boolean;
  cursor: boolean;
  claude: boolean;
  codex: boolean;
  antigravity: boolean;
  grok: boolean;
}

export const DEFAULT_QUOTA_FETCH_PROVIDERS: QuotaFetchProvidersConfig = {
  enabled: true,
  cursor: true,
  claude: true,
  codex: true,
  antigravity: true,
  grok: true,
};

export const QUOTA_PROVIDER_ORDER: PrimaryProviderId[] = [
  "cursor",
  "claude",
  "codex",
  "antigravity",
  "grok",
];