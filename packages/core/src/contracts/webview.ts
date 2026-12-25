import { z } from "zod";
import { ProviderIdSchema, SessionAnchorSchema, SessionIdSchema } from "./common.js";

/**
 * VS Code extension host ↔ webview UI `postMessage` protocol.
 * All messages include a discriminant `type` field.
 */

const BaseMessageSchema = z.object({
  requestId: z.string().optional(),
});

// --- Extension → Webview (responses & events) ---

export const WebviewReadyEventSchema = BaseMessageSchema.extend({
  type: z.literal("ready"),
  daemonConnected: z.boolean(),
  locale: z.string().optional(),
});

export const WebviewSessionsListSchema = BaseMessageSchema.extend({
  type: z.literal("sessions/list"),
  sessions: z.array(SessionAnchorSchema),
  possiblyStale: z.boolean(),
});

export const WebviewSearchResultsSchema = BaseMessageSchema.extend({
  type: z.literal("search/results"),
  query: z.string(),
  mode: z.enum(["quick", "deep"]),
  sessions: z.array(SessionAnchorSchema),
  hint: z.string().optional(),
  nextCursor: z.string().optional(),
});

export const WebviewSessionDetailSchema = BaseMessageSchema.extend({
  type: z.literal("session/detail"),
  sessionId: SessionIdSchema,
  title: z.string(),
  turnsJson: z.string(),
  truncated: z.boolean().optional(),
});

export const WebviewFileTimelineSchema = BaseMessageSchema.extend({
  type: z.literal("timeline/file"),
  fileQuery: z.string(),
  sessions: z.array(
    z.object({
      session_id: SessionIdSchema,
      title: z.string(),
      provider: ProviderIdSchema,
      change_count: z.number().int().nonnegative(),
      last_modified: z.string(),
    }),
  ),
});

export const WebviewUsageSchema = BaseMessageSchema.extend({
  type: z.literal("usage/dashboard"),
  payloadJson: z.string(),
});

export const WebviewErrorSchema = BaseMessageSchema.extend({
  type: z.literal("error"),
  message: z.string(),
  code: z.string().optional(),
});

export const WebviewToUiMessageSchema = z.discriminatedUnion("type", [
  WebviewReadyEventSchema,
  WebviewSessionsListSchema,
  WebviewSearchResultsSchema,
  WebviewSessionDetailSchema,
  WebviewFileTimelineSchema,
  WebviewUsageSchema,
  WebviewErrorSchema,
]);

// --- Webview → Extension (requests) ---

export const UiInitRequestSchema = BaseMessageSchema.extend({
  type: z.literal("init"),
});

export const UiListSessionsRequestSchema = BaseMessageSchema.extend({
  type: z.literal("sessions/list"),
  cwd: z.string().optional(),
  tool: ProviderIdSchema.optional(),
  limit: z.number().int().positive().max(10_000).default(1000),
  offset: z.number().int().nonnegative().optional(),
  append: z.boolean().optional(),
});

export const UiSearchRequestSchema = BaseMessageSchema.extend({
  type: z.literal("search"),
  query: z.string().min(1),
  mode: z.enum(["quick", "deep"]).default("quick"),
  cursor: z.string().optional(),
  tool: ProviderIdSchema.optional(),
  cwd: z.string().optional(),
});

export const UiOpenSessionRequestSchema = BaseMessageSchema.extend({
  type: z.literal("session/open"),
  sessionId: SessionIdSchema,
  turn: z.number().int().nonnegative().optional(),
});

export const UiFileTimelineRequestSchema = BaseMessageSchema.extend({
  type: z.literal("timeline/open"),
  file: z.string().min(3),
  limit: z.number().int().positive().max(5_000).optional(),
});

export const UiApplyChangeRequestSchema = BaseMessageSchema.extend({
  type: z.literal("apply/preview"),
  sessionId: SessionIdSchema,
  turnIndex: z.number().int().nonnegative(),
  filePath: z.string(),
  action: z.enum(["apply", "undo", "reapply"]),
});

export const UiMetaRequestSchema = BaseMessageSchema.extend({
  type: z.literal("meta"),
  sessionId: SessionIdSchema,
  action: z.enum(["pin", "unpin", "hide", "unhide", "rename", "delete"]),
  customTitle: z.string().optional(),
});

export const UiFromWebviewMessageSchema = z.discriminatedUnion("type", [
  UiInitRequestSchema,
  UiListSessionsRequestSchema,
  UiSearchRequestSchema,
  UiOpenSessionRequestSchema,
  UiFileTimelineRequestSchema,
  UiApplyChangeRequestSchema,
  UiMetaRequestSchema,
]);

export type WebviewToUiMessage = z.infer<typeof WebviewToUiMessageSchema>;
export type UiFromWebviewMessage = z.infer<typeof UiFromWebviewMessageSchema>;