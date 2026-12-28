import { z } from "zod";
import {
  IndexFreshnessSchema,
  ProviderIdSchema,
  SearchModeSchema,
  SessionAnchorSchema,
  SessionIdResolutionSchema,
  SessionIdSchema,
} from "./common.js";
import {
  FileChangeDiffSchema,
  FileChangeSummarySchema,
  FileTimelineEntrySchema,
  GrepMatchSchema,
  GetContextOutputSchema,
  GetSessionChangesOutputSchema,
  GetSessionOutputSchema,
  SearchSessionsOutputSchema,
} from "./mcp.js";

/** Local `shub serve` daemon: JSON over HTTP on 127.0.0.1 with Bearer token. */

export const DaemonErrorResponseSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export const DaemonOkSchema = <T extends z.ZodTypeAny>(data: T) =>
  z.object({
    ok: z.literal(true),
    data,
  });

// --- GET /health ---

export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
  version: z.string(),
  pid: z.number().int().positive(),
  uptime_seconds: z.number().nonnegative(),
  /** Monotonic counter for cross-window list sync (optional for older daemons). */
  data_revision: z.number().int().nonnegative().optional(),
  /** Git commit at daemon build time (optional for older daemons). */
  commit: z.string().optional(),
  /** Build timestamp `YYYY-MM-DD HH:mm` (optional for older daemons). */
  build_date: z.string().optional(),
});

// --- GET /index/status ---

export const BgIndexerStatusSchema = z.object({
  enabled: z.boolean(),
  state: z.enum(["idle", "scanning", "paused"]),
  pause_reason: z.enum(["high_load", "manual_reindex"]).optional(),
  scanned: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  indexed: z.number().int().nonnegative(),
  load_ratio: z.number().nonnegative().optional(),
  last_completed_at: z.string().optional(),
});

export const IndexStatusResponseSchema = z.object({
  db_path: z.string(),
  schema_version: z.string(),
  parser_version: z.string(),
  session_count: z.number().int().nonnegative(),
  message_count: z.number().int().nonnegative(),
  skipped_file_count: z.number().int().nonnegative(),
  index_freshness: IndexFreshnessSchema,
  watcher_enabled: z.boolean(),
  bg_indexer: BgIndexerStatusSchema.optional(),
  data_revision: z.number().int().nonnegative().optional(),
});

// --- POST /sessions/resolve ---

export const ResolveSessionIdRequestSchema = z.object({
  identifier: z.string().min(1),
  tool: ProviderIdSchema.optional(),
});

export const ResolveSessionIdResponseSchema = SessionIdResolutionSchema;

// --- GET /sessions/recent ---

export const SessionFacetsSchema = z.object({
  total_sessions: z.number().int().nonnegative(),
  by_provider: z.record(
    z.string(),
    z.object({
      count: z.number().int().nonnegative(),
      models: z.record(z.string(), z.number().int().nonnegative()),
    }),
  ),
  by_project: z
    .array(
      z.object({
        key: z.string(),
        path: z.string(),
        count: z.number().int().nonnegative(),
      }),
    )
    .optional(),
});

export const ListSessionsQuerySchema = z.object({
  cwd: z.string().optional(),
  tool: ProviderIdSchema.optional(),
  limit: z.coerce.number().int().positive().max(10_000).default(1000),
  offset: z.coerce.number().int().nonnegative().default(0),
  include_hidden: z.coerce.boolean().default(false),
});

export const ListSessionsResponseSchema = z.object({
  sessions: z.array(SessionAnchorSchema),
  index_freshness: IndexFreshnessSchema,
  total_count: z.number().int().nonnegative().optional(),
  has_more: z.boolean().optional(),
  next_offset: z.number().int().nonnegative().optional(),
  facets: SessionFacetsSchema.optional(),
});

// --- POST /sessions/search ---

export const SearchSessionsRequestSchema = z.object({
  query: z.string().trim().min(1),
  mode: SearchModeSchema.default("quick"),
  cursor: z.string().optional(),
  tool: ProviderIdSchema.optional(),
  cwd: z.string().optional(),
  timeframe: z.string().optional(),
  limit: z.number().int().positive().max(500).default(10),
});

export const SearchSessionsResponseSchema = SearchSessionsOutputSchema;

// --- GET /sessions/:sessionId ---

export const GetSessionQuerySchema = z.object({
  cursor: z.string().optional(),
  turn: z.coerce.number().int().nonnegative().optional(),
  max_chars: z.coerce.number().int().positive().max(200_000).default(8000),
  turn_limit: z.coerce.number().int().positive().max(50).default(10),
  max_tool_chars: z.coerce.number().int().positive().max(50_000).default(800),
});

export const GetSessionResponseSchema = GetSessionOutputSchema;

// --- POST /sessions/context ---

export const GetContextRequestSchema = z.object({
  session_id: z.union([SessionIdSchema, z.string()]).optional(),
  tool: ProviderIdSchema.optional(),
  which: z.literal("last").optional(),
  cwd: z.string().optional(),
  exclude_session_id: z.union([SessionIdSchema, z.string()]).optional(),
  query: z.string().optional(),
  max_chars: z.number().int().positive().max(200_000).default(8000),
  turn_count: z.number().int().min(0).max(20).default(7),
});

export const GetContextResponseSchema = GetContextOutputSchema;

// --- POST /sessions/changes ---

export const GetSessionChangesRequestSchema = z.object({
  session_id: z.union([SessionIdSchema, z.string()]).optional(),
  tool: ProviderIdSchema.optional(),
  which: z.literal("last").optional(),
  cwd: z.string().optional(),
  exclude_session_id: z.union([SessionIdSchema, z.string()]).optional(),
  file: z.string().optional(),
  format: z.enum(["summary", "diff"]).default("summary"),
  max_chars: z.number().int().positive().max(500_000).default(8000),
});

export const GetSessionChangesResponseSchema = GetSessionChangesOutputSchema;

// --- POST /timeline/file ---

export const FileTimelineRequestSchema = z.object({
  file: z.string().min(3),
  tool: ProviderIdSchema.optional(),
  cwd: z.string().optional(),
  limit: z.number().int().positive().max(5_000).default(200),
});

export const FileTimelineResponseSchema = z.object({
  file_query: z.string(),
  sessions: z.array(FileTimelineEntrySchema),
});

// --- POST /grep ---

export const GrepRequestSchema = z.object({
  pattern: z.string().min(1),
  tool: ProviderIdSchema.optional(),
  cwd: z.string().optional(),
  limit: z.number().int().positive().max(200).default(50),
});

export const GrepResponseSchema = z.object({
  matches: z.array(GrepMatchSchema),
  scanned_files: z.number().int().nonnegative().optional(),
  timed_out: z.boolean().optional(),
  next_cursor: z.string().optional(),
});

// --- POST /quota/refresh ---

export const QuotaRefreshRequestSchema = z.object({
  providers: z.array(ProviderIdSchema).optional(),
  config: z
    .object({
      enabled: z.boolean().optional(),
      cursor: z.boolean().optional(),
      claude: z.boolean().optional(),
      codex: z.boolean().optional(),
      antigravity: z.boolean().optional(),
      grok: z.boolean().optional(),
    })
    .optional(),
});

export const QuotaWindowSchema = z.object({
  id: z.string(),
  label: z.string(),
  usedPct: z.number().optional(),
  remainingPct: z.number().optional(),
  resetsAt: z.string().optional(),
  windowMinutes: z.number().optional(),
});

export const ProviderQuotaResultSchema = z.object({
  provider: ProviderIdSchema,
  planLabel: z.string().optional(),
  status: z.enum(["ok", "not_logged_in", "error", "disabled", "unsupported"]),
  reason: z.string().optional(),
  windows: z.array(QuotaWindowSchema),
  message: z.string().optional(),
  recordedAt: z.string(),
});

export const QuotaRefreshResponseSchema = z.object({
  results: z.array(ProviderQuotaResultSchema),
  quota_snapshots: z.array(
    z.object({
      provider: ProviderIdSchema,
      recorded_at: z.string(),
      used_pct: z.number().optional(),
      resets_at: z.string().optional(),
      raw_json: z.string(),
    }),
  ),
});

// --- GET /usage ---

export const UsageQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  cwd: z.string().optional(),
  group_by: z.enum(["day", "model", "project"]).default("day"),
});

export const UsageBucketSchema = z.object({
  key: z.string(),
  input_tokens: z.number().int().nonnegative(),
  output_tokens: z.number().int().nonnegative(),
  cache_read_tokens: z.number().int().nonnegative(),
  cache_creation_tokens: z.number().int().nonnegative(),
  estimated_cost_usd: z.number().nonnegative(),
  session_count: z.number().int().nonnegative(),
});

export const UsageResponseSchema = z.object({
  buckets: z.array(UsageBucketSchema),
  provider_buckets: z.array(UsageBucketSchema).optional(),
  model_buckets: z.array(UsageBucketSchema).optional(),
  daily_buckets: z.array(UsageBucketSchema).optional(),
  quota_snapshots: z
    .array(
      z.object({
        provider: ProviderIdSchema,
        recorded_at: z.string(),
        used_pct: z.number().optional(),
        resets_at: z.string().optional(),
        raw_json: z.string(),
      }),
    )
    .optional(),
});

// --- POST /meta ---

export const SessionMetaActionSchema = z.enum([
  "pin",
  "unpin",
  "hide",
  "unhide",
  "rename",
  "delete",
  "export_metadata",
]);

export const SessionMetaRequestSchema = z.object({
  session_id: SessionIdSchema,
  action: SessionMetaActionSchema,
  custom_title: z.string().optional(),
});

export const SessionMetaResponseSchema = z.object({
  session_id: SessionIdSchema,
  pinned: z.boolean().optional(),
  hidden: z.boolean().optional(),
  custom_title: z.string().nullable().optional(),
  deleted: z.boolean().optional(),
  metadata_export_path: z.string().optional(),
});

// --- POST /archive ---

export const ArchiveActionSchema = z.enum(["archive", "restore", "list"]);

export const ArchiveRequestSchema = z.object({
  action: ArchiveActionSchema,
  session_id: SessionIdSchema.optional(),
});

export const ArchiveResponseSchema = z.object({
  archives: z
    .array(
      z.object({
        session_id: SessionIdSchema,
        archive_path: z.string(),
        archived_at: z.string(),
        file_size: z.number().int().nonnegative(),
        sha256: z.string(),
      }),
    )
    .optional(),
  archive_path: z.string().optional(),
});

// --- POST /export | POST /import ---

export const ExportRequestSchema = z.object({
  session_ids: z.array(SessionIdSchema).min(1),
  format: z.enum(["markdown", "jsonl"]).default("markdown"),
  out_dir: z.string().optional(),
});

export const ExportResponseSchema = z.object({
  files: z.array(z.string()),
});

export const ImportRequestSchema = z.object({
  path: z.string(),
  format: z.enum(["markdown", "jsonl"]),
});

export const ImportResponseSchema = z.object({
  session_id: SessionIdSchema,
  imported_path: z.string(),
});

// --- POST /fork ---

export const ForkRequestSchema = z.object({
  session_id: SessionIdSchema,
  from_turn: z.number().int().nonnegative(),
  target_provider: ProviderIdSchema.optional(),
});

export const ForkResponseSchema = z.object({
  new_session_id: SessionIdSchema,
  output_path: z.string(),
});

// --- POST /convert ---

export const ConvertRequestSchema = z.object({
  session_id: SessionIdSchema,
  direction: z.enum(["claude_to_codex", "codex_to_claude"]),
  from_turn: z.number().int().nonnegative().default(0),
});

export const ConvertResponseSchema = z.object({
  output_path: z.string(),
  session_id: SessionIdSchema,
});

// --- POST /apply | /undo | /reapply ---

export const ApplyChangeRequestSchema = z.object({
  session_id: SessionIdSchema,
  turn_index: z.number().int().nonnegative(),
  file_path: z.string(),
  action: z.enum(["apply", "undo", "reapply"]),
  /** When true, skip write until user confirms in UI. */
  dry_run: z.boolean().default(false),
});

export const ApplyChangeResponseSchema = z.object({
  action: z.enum(["apply", "undo", "reapply"]),
  file_path: z.string(),
  before_sha256: z.string(),
  after_sha256: z.string().optional(),
  backup_path: z.string().optional(),
  conflict: z.boolean().optional(),
  conflict_message: z.string().optional(),
  diff_preview: z.string().optional(),
  applied: z.boolean(),
});

// --- POST /reindex ---

export const ReindexRequestSchema = z.object({
  full: z.boolean().default(false),
  providers: z.array(ProviderIdSchema).optional(),
});

export const ReindexResponseSchema = z.object({
  indexed_files: z.number().int().nonnegative(),
  skipped_files: z.number().int().nonnegative(),
  duration_ms: z.number().int().nonnegative(),
});

/** Route map for Wave 2 implementation. */
export const DAEMON_ROUTES = {
  health: { method: "GET", path: "/health" },
  indexStatus: { method: "GET", path: "/index/status" },
  resolveSession: { method: "POST", path: "/sessions/resolve" },
  listRecent: { method: "GET", path: "/sessions/recent" },
  search: { method: "POST", path: "/sessions/search" },
  getSession: { method: "GET", path: "/sessions/:sessionId" },
  getContext: { method: "POST", path: "/sessions/context" },
  getChanges: { method: "POST", path: "/sessions/changes" },
  fileTimeline: { method: "POST", path: "/timeline/file" },
  grep: { method: "POST", path: "/grep" },
  usage: { method: "GET", path: "/usage" },
  quotaRefresh: { method: "POST", path: "/quota/refresh" },
  meta: { method: "POST", path: "/meta" },
  archive: { method: "POST", path: "/archive" },
  export: { method: "POST", path: "/export" },
  import: { method: "POST", path: "/import" },
  fork: { method: "POST", path: "/fork" },
  convert: { method: "POST", path: "/convert" },
  apply: { method: "POST", path: "/apply" },
  reindex: { method: "POST", path: "/reindex" },
} as const;

export type DaemonRouteId = keyof typeof DAEMON_ROUTES;

// Re-export element schemas used by daemon responses
export { FileChangeSummarySchema, FileChangeDiffSchema };