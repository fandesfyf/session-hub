import { z } from "zod";

export const PRIMARY_PROVIDER_IDS = [
  "cursor",
  "codex",
  "claude",
  "antigravity",
  "grok",
] as const;

export const RESERVED_PROVIDER_IDS = [
  "opencode",
  "zcode",
  "dsh",
  "copilot",
] as const;

export const PROVIDER_IDS = [
  ...PRIMARY_PROVIDER_IDS,
  ...RESERVED_PROVIDER_IDS,
] as const;

export const ProviderIdSchema = z.enum(PROVIDER_IDS);

export const SessionIdSchema = z
  .string()
  .regex(
    /^(cursor|codex|claude|antigravity|grok|opencode|zcode|dsh|copilot):.+$/,
    "Expected namespaced session_id (provider:raw_id)",
  );

export const SessionAnchorSchema = z.object({
  session_id: SessionIdSchema,
  provider: ProviderIdSchema,
  title: z.string(),
  cwd: z.string().optional(),
  last_modified: z.string(),
  preview: z.string().optional(),
  turn_count: z.number().int().nonnegative().optional(),
  model: z.string().optional(),
  message_count: z.number().int().nonnegative().optional(),
  files_changed: z.number().int().nonnegative().optional(),
  file_size: z.number().int().nonnegative().optional(),
});

export const IndexFreshnessSchema = z.object({
  disk_latest_mtime_ms: z.number().int().nonnegative(),
  indexed_latest_turn_time_ms: z.number().int().nonnegative().nullable(),
  possibly_stale: z.boolean(),
  last_scan_at: z.string().optional(),
});

export const SessionIdCandidateSchema = z.object({
  session_id: SessionIdSchema,
  title: z.string(),
  provider: ProviderIdSchema,
  cwd: z.string().optional(),
  last_modified: z.string(),
});

export const SessionIdResolutionSchema = z.object({
  session_id: SessionIdSchema.optional(),
  candidates: z.array(SessionIdCandidateSchema).optional(),
  error: z.string().optional(),
});

export const McpUntrustedHistoryWrapperSchema = z.object({
  /** XML-like block body; always treated as inert historical data. */
  content: z.string(),
  untrusted: z.literal(true).default(true),
});

export const SearchModeSchema = z.enum(["quick", "deep"]);

export const SessionSelectorSchema = z.object({
  tool: ProviderIdSchema,
  which: z.literal("last"),
  cwd: z.string().optional(),
  exclude_session_id: z.union([SessionIdSchema, z.string()]).optional(),
});