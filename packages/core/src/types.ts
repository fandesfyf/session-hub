/**
 * Shared domain types for session-hub.
 * Runtime validation lives in `contracts/*`; these types mirror persisted/indexed shapes.
 */

/** First-wave providers with real local data sources on the reference machine. */
export type PrimaryProviderId =
  | "cursor"
  | "codex"
  | "claude"
  | "antigravity"
  | "grok";

/** Reserved for future ProviderAdapter implementations. */
export type ReservedProviderId =
  | "opencode"
  | "zcode"
  | "dsh"
  | "copilot";

export type ProviderId = PrimaryProviderId | ReservedProviderId;

/** Canonical session key: `provider:raw_id`. */
export type SessionId = `${ProviderId}:${string}`;

export type MessageRole = "user" | "assistant" | "system" | "tool";

export interface NormalizedMessage {
  seq: number;
  role: MessageRole;
  timestamp?: string | undefined;
  text: string;
  model?: string | undefined;
  tokensJson?: string | undefined;
  /** Provider-specific flags (e.g. sidechain, synthetic). */
  tags?: string[] | undefined;
}

export interface ToolCallRecord {
  id?: string | undefined;
  name: string;
  argumentsJson?: string | undefined;
  outputJson?: string | undefined;
  /** One-line summary for MCP `max_tool_chars` caps. */
  summaryLine?: string | undefined;
}

export interface FileChangeRecord {
  filePath: string;
  operation: "create" | "edit" | "delete";
  additions: number;
  deletions: number;
  timestamp?: string | undefined;
  turnIndex: number;
}

export interface NormalizedTurn {
  index: number;
  timestamp?: string | undefined;
  user?: NormalizedMessage | undefined;
  assistant?: NormalizedMessage | undefined;
  toolCalls?: ToolCallRecord[] | undefined;
  fileChanges?: FileChangeRecord[] | undefined;
  model?: string | undefined;
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
  cacheReadTokens?: number | undefined;
  cacheCreationTokens?: number | undefined;
  compactionEvent?: boolean | undefined;
}

export interface NormalizedSession {
  sessionId: SessionId;
  provider: ProviderId;
  rawId: string;
  projectPath?: string | undefined;
  canonicalProjectPath?: string | undefined;
  cwd?: string | undefined;
  title: string;
  customTitle?: string | undefined;
  startTime?: string | undefined;
  endTime?: string | undefined;
  lastModified: string;
  filePath: string;
  /** Original JSONL path when `filePath` points at imported Markdown or another derivative. */
  sourceFilePath?: string | undefined;
  fileSize: number;
  fileMtimeMs: number;
  parserVersion: string;
  sourceMissing: boolean;
  gitBranches?: string[] | undefined;
  modelsUsed?: string[] | undefined;
  userMessages: number;
  aiMessages: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  totalCost?: number | undefined;
  filesChanged: number;
  totalAdditions: number;
  totalDeletions: number;
  pinned: boolean;
  hidden: boolean;
  archived: boolean;
  turns?: NormalizedTurn[] | undefined;
  nativeResumeCommand?: string | undefined;
}

export interface ArchiveRecord {
  sessionId: SessionId;
  archivePath: string;
  archivedAt: string;
  fileSize: number;
  sha256: string;
}

export interface QuotaSnapshot {
  id?: number | undefined;
  provider: ProviderId;
  recordedAt: string;
  windowLabel?: string | undefined;
  usedPct?: number | undefined;
  resetsAt?: string | undefined;
  rawJson: string;
}

export type ApplyAction = "apply" | "undo" | "reapply";

export interface ApplyHistoryRecord {
  id?: number | undefined;
  sessionId: SessionId;
  turnIndex: number;
  filePath: string;
  action: ApplyAction;
  beforeSha256: string;
  afterSha256: string;
  backupPath: string;
  appliedAt: string;
}

/** Result of resolving a user-supplied session identifier. */
export interface SessionIdResolution {
  /** Single unambiguous match. */
  sessionId?: SessionId | undefined;
  /** Multiple title or bare-id matches — caller must disambiguate. */
  candidates?: SessionAnchor[] | undefined;
  /** Human-readable reason when resolution failed. */
  error?: string | undefined;
}

/** Lightweight session pointer used in lists, search, MCP anchors. */
export interface SessionAnchor {
  sessionId: SessionId;
  provider: ProviderId;
  title: string;
  cwd?: string | undefined;
  lastModified: string;
  preview?: string | undefined;
  turnCount?: number | undefined;
  model?: string | undefined;
  userMessages?: number | undefined;
  aiMessages?: number | undefined;
  filesChanged?: number | undefined;
  fileSize?: number | undefined;
}

/** Index freshness telemetry (disk vs indexed). */
export interface IndexFreshness {
  /** Max mtime among watched provider JSONL files on disk (ISO or ms). */
  diskLatestMtimeMs: number;
  /** Newest indexed turn/message timestamp in the DB. */
  indexedLatestTurnTimeMs: number | null;
  /** True when disk appears newer than the index (may need refresh). */
  possiblyStale: boolean;
  lastScanAt?: string | undefined;
}