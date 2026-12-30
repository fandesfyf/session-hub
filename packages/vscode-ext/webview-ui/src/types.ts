/** Mirrors `packages/core/src/contracts/common.ts` — duplicated here to avoid core dependency in webview bundle. */

export const PRIMARY_PROVIDER_IDS = [
  "cursor",
  "codex",
  "claude",
  "antigravity",
  "grok",
] as const;

export type ProviderId = (typeof PRIMARY_PROVIDER_IDS)[number];

export type SessionId = `${ProviderId}:${string}`;

export interface SessionAnchor {
  session_id: SessionId;
  provider: ProviderId;
  title: string;
  cwd?: string;
  last_modified: string;
  preview?: string;
  turn_count?: number;
  model?: string;
  /** Optional; from host index pricing estimate */
  estimated_cost_usd?: number;
  pinned?: boolean;
  message_count?: number;
  files_changed?: number;
  file_size?: number;
}

export interface SessionTurn {
  turn_index: number;
  user_text?: string;
  assistant_text?: string;
  tool_summaries?: string[];
  truncated?: boolean;
  model?: string;
  effort?: string;
  input_tokens?: number;
  output_tokens?: number;
  cache_read_tokens?: number;
  context_window?: number;
  context_used_tokens?: number;
  timestamp?: string;
}

export interface SessionDetailMeta {
  cwd?: string;
  provider?: ProviderId;
  startTime?: string;
  endTime?: string;
  lastModified?: string;
  totalTurns?: number;
  durationMs?: number;
  filesChanged?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
  totalCost?: number;
  contextWindow?: number;
  contextUsedTokens?: number;
  messageCount?: number;
  modelsUsed?: string[];
}

export interface SessionListFacets {
  totalSessions: number;
  byProvider: Record<
    ProviderId,
    {
      count: number;
      models: Record<string, number>;
    }
  >;
  byProject?: Array<{ key: string; path: string; count: number }>;
}

export interface SessionDetailPayload {
  session_id: SessionId;
  title: string;
  turns: SessionTurn[];
  truncated?: boolean;
  meta?: SessionDetailMeta;
}

export interface FileChangeSummary {
  file_path: string;
  operation: "create" | "edit" | "delete";
  additions: number;
  deletions: number;
  turn_index: number;
}

export interface FileChangeDiff extends FileChangeSummary {
  diff: string;
  truncated?: boolean;
}

export interface SessionChangesPayload {
  session_id: SessionId;
  format: "summary" | "diff";
  files: Array<FileChangeSummary | FileChangeDiff>;
  truncated?: boolean;
}

export interface UsageBucket {
  key: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  estimated_cost_usd: number;
  session_count: number;
}

export interface UsageDashboardPayload {
  buckets: UsageBucket[];
  model_buckets?: UsageBucket[];
  daily_buckets?: UsageBucket[];
  quota_snapshots?: Array<{
    provider: ProviderId;
    recorded_at: string;
    used_pct?: number;
    resets_at?: string;
    raw_json: string;
  }>;
  /** Optional pre-aggregated totals from host */
  totals?: {
    session_count: number;
    total_tokens: number;
    estimated_cost_usd: number;
  };
  /** day -> active session count */
  activity_by_day?: Record<string, number>;
  tokens_by_day?: Record<string, number>;
  cost_by_day?: Record<string, number>;
  providers_without_local_tokens?: ProviderId[];
  timeframe?: "7d" | "30d" | "all";
  by_provider?: Partial<
    Record<ProviderId, { tokens: number; cost_usd: number; session_count: number }>
  >;
}

export type AppView =
  | "sessions"
  | "session"
  | "search"
  | "diff"
  | "timeline"
  | "dashboard"
  | "agents"
  | "setup";

export type AgentConfigScope = "global" | "workspace";

export interface AgentSkillEntry {
  provider: ProviderId;
  scope: AgentConfigScope;
  name: string;
  path: string;
  description?: string;
}

export interface AgentRuleEntry {
  provider: ProviderId;
  scope: AgentConfigScope;
  name: string;
  path: string;
  preview?: string;
}

export interface AgentMcpEntry {
  provider: ProviderId;
  scope: AgentConfigScope;
  name: string;
  configPath: string;
  transport: "stdio" | "http" | "unknown";
  command?: string;
  url?: string;
  envKeys?: string[];
  enabled?: boolean;
}

export interface AgentsScanPayload {
  skills: AgentSkillEntry[];
  rules: AgentRuleEntry[];
  mcp: AgentMcpEntry[];
  scannedAt: string;
  workspaceFolders: string[];
  scanError?: string;
}

export type WebviewLayoutMode = "sidebar" | "panel";

export type BgIndexerUiState = "idle" | "scanning" | "paused";

export interface IndexStatusPayload {
  state: BgIndexerUiState;
  pauseReason?: "high_load" | "manual_reindex";
  scanned: number;
  total: number;
  indexed: number;
  loadRatio?: number;
}

export type SetupInstallTarget = "cursor" | "claude" | "codex";

export type BundledSkillId = "session-hub" | "session-handoff";

export interface SetupSkillStatus {
  id: BundledSkillId;
  installed: boolean;
  path: string;
}

export interface SetupTargetStatus {
  mcpInstalled: boolean;
  mcpPath: string;
  skillInstalled: boolean;
  skillPath: string;
  skills?: SetupSkillStatus[];
}

export interface VersionTriple {
  version: string;
  commit?: string;
  buildDate?: string;
}

export type ShubChannel = "dev" | "release" | "custom" | "auto";

export interface ShubChannelInfo {
  channel: ShubChannel;
  configuredPath: string;
  activePath: string;
  devAvailable: boolean;
  devPath?: string;
  releaseAvailable: boolean;
  releasePath?: string;
}

export interface SetupVersionInfo {
  extension: VersionTriple;
  daemon: VersionTriple | null;
  daemonConnected: boolean;
  mismatch: boolean;
  shubChannel?: ShubChannelInfo;
}

export interface SetupStatusPayload {
  cursor: SetupTargetStatus;
  claude: SetupTargetStatus;
  codex: SetupTargetStatus;
  versionInfo: SetupVersionInfo;
}

export interface FileTimelineEntry {
  session_id: SessionId;
  title: string;
  provider: ProviderId;
  change_count: number;
  last_modified: string;
}