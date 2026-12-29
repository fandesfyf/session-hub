import { z } from "zod";
import {
  IndexFreshnessSchema,
  ProviderIdSchema,
  SearchModeSchema,
  SessionAnchorSchema,
  SessionIdSchema,
} from "./common.js";

// --- list_recent_sessions ---

export const ListRecentSessionsInputSchema = z.object({
  cwd: z.string().optional(),
  tool: ProviderIdSchema.optional(),
  limit: z.number().int().positive().max(100).default(10),
});

export const ListRecentSessionsOutputSchema = z.object({
  sessions: z.array(SessionAnchorSchema),
  index_freshness: IndexFreshnessSchema,
});

// --- search_sessions ---

const McpSessionFilterFields = {
  /** Case-insensitive substring on session / message model fields. */
  model: z.string().optional(),
  /** Match sessions or JSONL lines referencing this tool name when available. */
  tool_name: z.string().optional(),
  /** Inclusive lower bound (ISO date/time). */
  since: z.string().optional(),
  /** Inclusive upper bound (ISO date/time). */
  until: z.string().optional(),
  /** When set, include only sessions (or grep hits) with error / interrupted markers. */
  has_error: z.boolean().optional(),
} as const;

export const SearchSessionsInputSchema = z.object({
  query: z.string().min(1),
  mode: SearchModeSchema.default("quick"),
  cursor: z.string().optional(),
  tool: ProviderIdSchema.optional(),
  cwd: z.string().optional(),
  /** Recency window, e.g. `7d`, `24h`, `30m`. */
  timeframe: z.string().optional(),
  limit: z.number().int().positive().max(100).default(10),
  ...McpSessionFilterFields,
});

export const SearchSessionsOutputSchema = z.object({
  sessions: z.array(SessionAnchorSchema),
  mode: SearchModeSchema,
  /** Set when quick mode had no relevant hits and deep was used automatically. */
  hint: z.string().optional(),
  /** Present when deep scan can continue from older history. */
  next_cursor: z.string().optional(),
  index_freshness: IndexFreshnessSchema.optional(),
});

// --- get_context ---

export const GetContextInputSchema = z
  .object({
    session_id: z.union([SessionIdSchema, z.string()]).optional(),
    tool: ProviderIdSchema.optional(),
    which: z.literal("last").optional(),
    cwd: z.string().optional(),
    exclude_session_id: z.union([SessionIdSchema, z.string()]).optional(),
    query: z.string().optional(),
    max_chars: z.number().int().positive().max(200_000).default(8000),
    /**
     * Newest turns to include. `0` with `query` returns matching passages only.
     */
    turn_count: z.number().int().min(0).max(20).default(7),
  })
  .superRefine((val, ctx) => {
    const hasSelector = val.which === "last" && val.tool !== undefined;
    const hasSession = val.session_id !== undefined && val.session_id.length > 0;
    if (!hasSelector && !hasSession) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide session_id or { tool, which: \"last\" }",
      });
    }
    if (val.which === "last" && !val.tool) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "which:\"last\" requires tool",
        path: ["tool"],
      });
    }
  });

export const ContextPassageSchema = z.object({
  turn_index: z.number().int().nonnegative(),
  role: z.enum(["user", "assistant"]).optional(),
  text: z.string(),
  matched_query: z.boolean().optional(),
});

export const GetContextOutputSchema = z.object({
  session_id: SessionIdSchema,
  title: z.string(),
  passages: z.array(ContextPassageSchema),
  /** Rendered block for agents; wrapped with untrusted marker at serve time. */
  context_block: z.string(),
  truncated: z.boolean(),
  turns_clipped: z.boolean(),
  chars_used: z.number().int().nonnegative(),
  turn_count_applied: z.number().int().nonnegative(),
});

// --- get_session ---

export const GetSessionInputSchema = z.object({
  session_id: z.union([SessionIdSchema, z.string()]),
  cursor: z.string().optional(),
  /** 0 = first turn of the session (chronological). */
  turn: z.number().int().nonnegative().optional(),
  max_chars: z.number().int().positive().max(200_000).default(8000),
  turn_limit: z.number().int().positive().max(50).default(10),
  max_tool_chars: z.number().int().positive().max(50_000).default(800),
});

export const SessionTurnPageSchema = z.object({
  turn_index: z.number().int().nonnegative(),
  user_text: z.string().optional(),
  assistant_text: z.string().optional(),
  tool_summaries: z.array(z.string()).optional(),
  truncated: z.boolean().optional(),
  timestamp: z.string().optional(),
  model: z.string().optional(),
});

export const SessionPageMetaSchema = z.object({
  cwd: z.string().optional(),
  provider: ProviderIdSchema.optional(),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  last_modified: z.string().optional(),
  total_turns: z.number().int().nonnegative().optional(),
  duration_ms: z.number().int().nonnegative().optional(),
  files_changed: z.number().int().nonnegative().optional(),
  message_count: z.number().int().nonnegative().optional(),
  input_tokens: z.number().int().nonnegative().optional(),
  output_tokens: z.number().int().nonnegative().optional(),
  cache_read_tokens: z.number().int().nonnegative().optional(),
  cache_creation_tokens: z.number().int().nonnegative().optional(),
  total_cost: z.number().nonnegative().optional(),
  models_used: z.array(z.string()).optional(),
});

export const GetSessionOutputSchema = z.object({
  session_id: SessionIdSchema,
  title: z.string(),
  turns: z.array(SessionTurnPageSchema),
  meta: SessionPageMetaSchema.optional(),
  next_cursor: z.string().optional(),
  truncated: z.boolean().optional(),
});

// --- grep_sessions ---

export const GrepSessionsInputSchema = z.object({
  pattern: z.string().min(1),
  tool: ProviderIdSchema.optional(),
  cwd: z.string().optional(),
  limit: z.number().int().positive().max(200).default(50),
  ...McpSessionFilterFields,
});

// --- Session management (opt-in write) ---

export const ExportSessionMarkdownInputSchema = z.object({
  session_id: z.union([SessionIdSchema, z.string()]),
  /** Writes markdown to disk only when MCP write tools are enabled. */
  output_path: z.string().optional(),
});

export const ExportSessionMarkdownOutputSchema = z.object({
  session_id: SessionIdSchema,
  markdown: z.string(),
  wrote_path: z.string().optional(),
});

export const RenameSessionInputSchema = z.object({
  session_id: z.union([SessionIdSchema, z.string()]),
  title: z.string().min(1).max(500),
});

export const PinSessionInputSchema = z.object({
  session_id: z.union([SessionIdSchema, z.string()]),
  pinned: z.boolean(),
});

export const HideSessionInputSchema = z.object({
  session_id: z.union([SessionIdSchema, z.string()]),
  hidden: z.boolean(),
});

export const SessionMetaMutationOutputSchema = z.object({
  session_id: SessionIdSchema,
  ok: z.literal(true),
  pinned: z.boolean().optional(),
  hidden: z.boolean().optional(),
  title: z.string().optional(),
});

export const GrepMatchSchema = z.object({
  session_id: SessionIdSchema,
  title: z.string(),
  file_path: z.string(),
  line_number: z.number().int().positive().optional(),
  snippet: z.string(),
  last_modified: z.string(),
});

export const GrepSessionsOutputSchema = z.object({
  matches: z.array(GrepMatchSchema),
  scanned_files: z.number().int().nonnegative().optional(),
  timed_out: z.boolean().optional(),
  next_cursor: z.string().optional(),
});

// --- get_session_changes ---

export const SessionChangesFormatSchema = z.enum(["summary", "diff"]);

export const GetSessionChangesInputSchema = z
  .object({
    session_id: z.union([SessionIdSchema, z.string()]).optional(),
    tool: ProviderIdSchema.optional(),
    which: z.literal("last").optional(),
    cwd: z.string().optional(),
    exclude_session_id: z.union([SessionIdSchema, z.string()]).optional(),
    file: z.string().optional(),
    format: SessionChangesFormatSchema.default("summary"),
    max_chars: z.number().int().positive().max(500_000).default(8000),
  })
  .superRefine((val, ctx) => {
    const hasSelector = val.which === "last" && val.tool !== undefined;
    const hasSession = val.session_id !== undefined && val.session_id.length > 0;
    if (!hasSelector && !hasSession) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide session_id or { tool, which: \"last\" }",
      });
    }
  });

export const FileChangeSummarySchema = z.object({
  file_path: z.string(),
  operation: z.enum(["create", "edit", "delete"]),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  turn_index: z.number().int().nonnegative(),
});

export const FileChangeDiffSchema = FileChangeSummarySchema.extend({
  diff: z.string(),
  truncated: z.boolean().optional(),
});

export const GetSessionChangesOutputSchema = z.object({
  session_id: SessionIdSchema,
  format: SessionChangesFormatSchema,
  files: z.array(z.union([FileChangeDiffSchema, FileChangeSummarySchema])),
  truncated: z.boolean().optional(),
});

// --- get_file_sessions ---

export const GetFileSessionsInputSchema = z.object({
  file: z.string().min(3),
  tool: ProviderIdSchema.optional(),
  cwd: z.string().optional(),
  limit: z.number().int().positive().max(50).default(10),
});

export const FileTimelineEntrySchema = z.object({
  session_id: SessionIdSchema,
  title: z.string(),
  provider: ProviderIdSchema,
  cwd: z.string().optional(),
  last_modified: z.string(),
  change_count: z.number().int().nonnegative(),
  turn_indices: z.array(z.number().int().nonnegative()).optional(),
});

export const GetFileSessionsOutputSchema = z.object({
  file_query: z.string(),
  sessions: z.array(FileTimelineEntrySchema),
});

// --- Inferred TS types ---

export type ListRecentSessionsInput = z.infer<typeof ListRecentSessionsInputSchema>;
export type ListRecentSessionsOutput = z.infer<typeof ListRecentSessionsOutputSchema>;
export type SearchSessionsInput = z.infer<typeof SearchSessionsInputSchema>;
export type SearchSessionsOutput = z.infer<typeof SearchSessionsOutputSchema>;
export type GetContextInput = z.infer<typeof GetContextInputSchema>;
export type GetContextOutput = z.infer<typeof GetContextOutputSchema>;
export type GetSessionInput = z.infer<typeof GetSessionInputSchema>;
export type GetSessionOutput = z.infer<typeof GetSessionOutputSchema>;
export type GrepSessionsInput = z.infer<typeof GrepSessionsInputSchema>;
export type GrepSessionsOutput = z.infer<typeof GrepSessionsOutputSchema>;
export type GetSessionChangesInput = z.infer<typeof GetSessionChangesInputSchema>;
export type GetSessionChangesOutput = z.infer<typeof GetSessionChangesOutputSchema>;
export type GetFileSessionsInput = z.infer<typeof GetFileSessionsInputSchema>;
export type GetFileSessionsOutput = z.infer<typeof GetFileSessionsOutputSchema>;
export type ExportSessionMarkdownInput = z.infer<typeof ExportSessionMarkdownInputSchema>;
export type ExportSessionMarkdownOutput = z.infer<typeof ExportSessionMarkdownOutputSchema>;
export type RenameSessionInput = z.infer<typeof RenameSessionInputSchema>;
export type PinSessionInput = z.infer<typeof PinSessionInputSchema>;
export type HideSessionInput = z.infer<typeof HideSessionInputSchema>;
export type SessionMetaMutationOutput = z.infer<typeof SessionMetaMutationOutputSchema>;

export const MCP_TOOL_NAMES = [
  "list_recent_sessions",
  "search_sessions",
  "get_context",
  "get_session",
  "grep_sessions",
  "get_session_changes",
  "get_file_sessions",
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

/** Read-only tools beyond the original seven (always registered). */
export const MCP_READONLY_EXTRA_TOOL_NAMES = ["export_session_markdown"] as const;

/** Metadata mutations; registered only when write tools are enabled. */
export const MCP_WRITE_TOOL_NAMES = [
  "rename_session",
  "pin_session",
  "hide_session",
] as const;

export type McpReadonlyExtraToolName = (typeof MCP_READONLY_EXTRA_TOOL_NAMES)[number];
export type McpWriteToolName = (typeof MCP_WRITE_TOOL_NAMES)[number];
export type McpExtendedToolName =
  | McpToolName
  | McpReadonlyExtraToolName
  | McpWriteToolName;

export const McpToolInputSchemas = {
  list_recent_sessions: ListRecentSessionsInputSchema,
  search_sessions: SearchSessionsInputSchema,
  get_context: GetContextInputSchema,
  get_session: GetSessionInputSchema,
  grep_sessions: GrepSessionsInputSchema,
  get_session_changes: GetSessionChangesInputSchema,
  get_file_sessions: GetFileSessionsInputSchema,
  export_session_markdown: ExportSessionMarkdownInputSchema,
  rename_session: RenameSessionInputSchema,
  pin_session: PinSessionInputSchema,
  hide_session: HideSessionInputSchema,
} as const satisfies Record<McpExtendedToolName, z.ZodTypeAny>;