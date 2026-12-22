import { SessionIdSchema, UiFromWebviewMessageSchema } from "@session-hub/core";
import type { SessionId, UiFromWebviewMessage } from "@session-hub/core";

export type UiExtensionMessage =
  | { type: "usage/fetch"; requestId?: string }
  | {
      type: "changes/load";
      requestId?: string;
      sessionId: SessionId;
      format: "summary" | "diff";
      file?: string;
    }
  | {
      type: "host/resume";
      requestId?: string;
      sessionId: SessionId;
      copyOnly?: boolean;
    }
  | { type: "host/export"; requestId?: string; sessionId: SessionId }
  | { type: "host/archive"; requestId?: string; sessionId: SessionId };

export type ParsedInbound =
  | { kind: "official"; message: UiFromWebviewMessage }
  | { kind: "extension"; message: UiExtensionMessage }
  | { kind: "invalid"; message: string };

function record(raw: unknown): Record<string, unknown> | undefined {
  return typeof raw === "object" && raw !== null
    ? (raw as Record<string, unknown>)
    : undefined;
}

function optionalRequestId(o: Record<string, unknown>): string | undefined {
  return typeof o.requestId === "string" ? o.requestId : undefined;
}

function parseSessionId(o: Record<string, unknown>, key: string): SessionId | undefined {
  const v = o[key];
  if (typeof v !== "string") {
    return undefined;
  }
  const parsed = SessionIdSchema.safeParse(v);
  return parsed.success ? (parsed.data as SessionId) : undefined;
}

export function parseInboundWebviewMessage(raw: unknown): ParsedInbound {
  const official = UiFromWebviewMessageSchema.safeParse(raw);
  if (official.success) {
    return { kind: "official", message: official.data };
  }

  const o = record(raw);
  if (!o || typeof o.type !== "string") {
    return { kind: "invalid", message: official.error.message };
  }

  const requestId = optionalRequestId(o);

  switch (o.type) {
    case "usage/fetch":
      return { kind: "extension", message: { type: "usage/fetch", requestId } };
    case "changes/load": {
      const sessionId = parseSessionId(o, "sessionId");
      const format = o.format;
      if (!sessionId || (format !== "summary" && format !== "diff")) {
        break;
      }
      return {
        kind: "extension",
        message: {
          type: "changes/load",
          requestId,
          sessionId,
          format,
          file: typeof o.file === "string" ? o.file : undefined,
        },
      };
    }
    case "host/resume": {
      const sessionId = parseSessionId(o, "sessionId");
      if (!sessionId) {
        break;
      }
      return {
        kind: "extension",
        message: {
          type: "host/resume",
          requestId,
          sessionId,
          copyOnly: o.copyOnly === true,
        },
      };
    }
    case "host/export": {
      const sessionId = parseSessionId(o, "sessionId");
      if (!sessionId) {
        break;
      }
      return {
        kind: "extension",
        message: { type: "host/export", requestId, sessionId },
      };
    }
    case "host/archive": {
      const sessionId = parseSessionId(o, "sessionId");
      if (!sessionId) {
        break;
      }
      return {
        kind: "extension",
        message: { type: "host/archive", requestId, sessionId },
      };
    }
    default:
      break;
  }

  return { kind: "invalid", message: official.error.message };
}