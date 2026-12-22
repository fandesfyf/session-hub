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

export interface SessionDetailPayload {
  session_id: SessionId;
  title: string;
  turns: SessionTurn[];
  truncated?: boolean;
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
  /** day -> activity count for heatmap */
  activity_by_day?: Record<string, number>;
}

export type AppView = "session" | "search" | "diff" | "dashboard";