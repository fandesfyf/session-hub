import { SessionIdSchema, UiFromWebviewMessageSchema } from "@session-hub/core";
import type { ProviderId, SessionId, UiFromWebviewMessage } from "@session-hub/core";

import {
  parseInstallTarget,
  parsePanelView,
  parseProviderId,
  type PanelView,
} from "./parse-utils.js";

export type UiExtensionMessage =
  | {
      type: "usage/fetch";
      requestId?: string;
      timeframe?: "7d" | "30d" | "all";
    }
  | {
      type: "quota/refresh";
      requestId?: string;
      force?: boolean;
    }
  | { type: "settings/quota/fetch"; requestId?: string }
  | {
      type: "settings/quota/update";
      requestId?: string;
      patch: {
        enabled?: boolean;
        cursor?: boolean;
        claude?: boolean;
        codex?: boolean;
        antigravity?: boolean;
        grok?: boolean;
      };
    }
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
      cwd?: string;
    }
  | { type: "host/export"; requestId?: string; sessionId: SessionId }
  | { type: "host/archive"; requestId?: string; sessionId: SessionId }
  | {
      type: "host/rename";
      requestId?: string;
      sessionId: SessionId;
      title: string;
    }
  | { type: "setup/status"; requestId?: string }
  | {
      type: "setup/install-mcp";
      requestId?: string;
      target: "cursor" | "claude" | "codex" | "all";
    }
  | {
      type: "setup/remove-mcp";
      requestId?: string;
      target: "cursor" | "claude" | "codex";
    }
  | {
      type: "setup/install-skill";
      requestId?: string;
      target: "cursor" | "claude" | "codex" | "all";
      skillId?: "session-hub" | "session-handoff";
    }
  | {
      type: "setup/remove-skill";
      requestId?: string;
      target: "cursor" | "claude" | "codex";
      skillId: "session-hub" | "session-handoff";
    }
  | { type: "setup/install-all"; requestId?: string }
  | { type: "daemon/restart"; requestId?: string }
  | { type: "daemon/update"; requestId?: string }
  | { type: "daemon/uninstall"; requestId?: string }
  | { type: "daemon/reconnect"; requestId?: string }
  | {
      type: "setup/switch-shub";
      requestId?: string;
      mode: "dev" | "release" | "auto";
    }
  | {
      type: "panel/open";
      requestId?: string;
      view: PanelView;
      sessionId?: SessionId;
      turn?: number;
    }
  | {
      type: "sessions/list";
      requestId?: string;
      cwd?: string;
      tool?: ProviderId;
      limit?: number;
      offset?: number;
      append?: boolean;
      includeHidden?: boolean;
      query?: string;
      model?: string;
    }
  | { type: "host/copy-text"; requestId?: string; text: string; label?: string }
  | { type: "agents/scan"; requestId?: string }
  | { type: "host/open-file"; requestId?: string; path: string }
  | {
      type: "search/preview";
      requestId?: string;
      query: string;
      limit?: number;
    };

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

function hasExtendedSessionsList(o: Record<string, unknown>): boolean {
  return (
    "includeHidden" in o ||
    "offset" in o ||
    "append" in o ||
    (typeof o.model === "string" && o.model.length > 0) ||
    (typeof o.query === "string" && o.query.length > 0) ||
    (typeof o.limit === "number" && o.limit > 100)
  );
}

function parseExtendedSessionsList(
  o: Record<string, unknown>,
  requestId: string | undefined,
): UiExtensionMessage | undefined {
  return {
    type: "sessions/list",
    requestId,
    cwd: typeof o.cwd === "string" ? o.cwd : undefined,
    tool: parseProviderId(o.tool),
    limit: typeof o.limit === "number" ? o.limit : undefined,
    offset: typeof o.offset === "number" ? o.offset : undefined,
    append: o.append === true,
    includeHidden: o.includeHidden === true,
    query: typeof o.query === "string" ? o.query : undefined,
    model: typeof o.model === "string" ? o.model : undefined,
  };
}

function parseUsageTimeframe(
  raw: unknown,
): "7d" | "30d" | "all" | undefined {
  if (raw === "7d" || raw === "30d" || raw === "all") {
    return raw;
  }
  return undefined;
}

export function parseInboundWebviewMessage(raw: unknown): ParsedInbound {
  const o = record(raw);
  if (o && typeof o.type === "string") {
    const requestId = optionalRequestId(o);
    switch (o.type) {
      case "setup/status":
        return { kind: "extension", message: { type: "setup/status", requestId } };
      case "setup/install-mcp": {
        const target = parseInstallTarget(o.target);
        if (target) {
          return {
            kind: "extension",
            message: { type: "setup/install-mcp", requestId, target },
          };
        }
        break;
      }
      case "setup/remove-mcp": {
        const target = parseInstallTarget(o.target);
        if (target && target !== "all") {
          return {
            kind: "extension",
            message: { type: "setup/remove-mcp", requestId, target },
          };
        }
        break;
      }
      case "setup/install-skill": {
        const target = parseInstallTarget(o.target);
        const skillId =
          o.skillId === "session-hub" || o.skillId === "session-handoff"
            ? o.skillId
            : undefined;
        if (target) {
          return {
            kind: "extension",
            message: { type: "setup/install-skill", requestId, target, skillId },
          };
        }
        break;
      }
      case "setup/remove-skill": {
        const target = parseInstallTarget(o.target);
        const skillId =
          o.skillId === "session-hub" || o.skillId === "session-handoff"
            ? o.skillId
            : undefined;
        if (target && target !== "all" && skillId) {
          return {
            kind: "extension",
            message: { type: "setup/remove-skill", requestId, target, skillId },
          };
        }
        break;
      }
      case "setup/install-all":
        return { kind: "extension", message: { type: "setup/install-all", requestId } };
      case "daemon/restart":
        return { kind: "extension", message: { type: "daemon/restart", requestId } };
      case "daemon/update":
        return { kind: "extension", message: { type: "daemon/update", requestId } };
      case "daemon/uninstall":
        return { kind: "extension", message: { type: "daemon/uninstall", requestId } };
      case "setup/switch-shub": {
        const mode = o.mode;
        if (mode === "dev" || mode === "release" || mode === "auto") {
          return {
            kind: "extension",
            message: { type: "setup/switch-shub", requestId, mode },
          };
        }
        break;
      }
      case "daemon/reconnect":
        return { kind: "extension", message: { type: "daemon/reconnect", requestId } };
      case "panel/open": {
        const view = parsePanelView(o.view);
        if (view) {
          return {
            kind: "extension",
            message: {
              type: "panel/open",
              requestId,
              view,
              sessionId: parseSessionId(o, "sessionId"),
              turn: typeof o.turn === "number" ? o.turn : undefined,
            },
          };
        }
        break;
      }
      case "sessions/list":
        if (hasExtendedSessionsList(o)) {
          return {
            kind: "extension",
            message: parseExtendedSessionsList(o, requestId)!,
          };
        }
        break;
      case "usage/fetch":
        return {
          kind: "extension",
          message: {
            type: "usage/fetch",
            requestId,
            timeframe: parseUsageTimeframe(o.timeframe),
          },
        };
      case "quota/refresh":
        return {
          kind: "extension",
          message: {
            type: "quota/refresh",
            requestId,
            force: o.force === true,
          },
        };
      case "settings/quota/fetch":
        return {
          kind: "extension",
          message: { type: "settings/quota/fetch", requestId },
        };
      case "settings/quota/update": {
        const patchRaw = o.patch;
        if (patchRaw && typeof patchRaw === "object") {
          const p = patchRaw as Record<string, unknown>;
          return {
            kind: "extension",
            message: {
              type: "settings/quota/update",
              requestId,
              patch: {
                ...(typeof p.enabled === "boolean" ? { enabled: p.enabled } : {}),
                ...(typeof p.cursor === "boolean" ? { cursor: p.cursor } : {}),
                ...(typeof p.claude === "boolean" ? { claude: p.claude } : {}),
                ...(typeof p.codex === "boolean" ? { codex: p.codex } : {}),
                ...(typeof p.antigravity === "boolean"
                  ? { antigravity: p.antigravity }
                  : {}),
                ...(typeof p.grok === "boolean" ? { grok: p.grok } : {}),
              },
            },
          };
        }
        break;
      }
      case "host/copy-text": {
        const text = typeof o.text === "string" ? o.text : undefined;
        if (!text) {
          break;
        }
        return {
          kind: "extension",
          message: {
            type: "host/copy-text",
            requestId,
            text,
            label: typeof o.label === "string" ? o.label : undefined,
          },
        };
      }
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
            cwd: typeof o.cwd === "string" ? o.cwd : undefined,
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
      case "host/rename": {
        const sessionId = parseSessionId(o, "sessionId");
        const title = typeof o.title === "string" ? o.title : undefined;
        if (!sessionId || title === undefined) {
          break;
        }
        return {
          kind: "extension",
          message: { type: "host/rename", requestId, sessionId, title },
        };
      }
      case "agents/scan":
        return { kind: "extension", message: { type: "agents/scan", requestId } };
      case "host/open-file": {
        const filePath = typeof o.path === "string" ? o.path : undefined;
        if (!filePath) {
          break;
        }
        return {
          kind: "extension",
          message: { type: "host/open-file", requestId, path: filePath },
        };
      }
      case "search/preview": {
        const query = typeof o.query === "string" ? o.query.trim() : "";
        if (!query) {
          break;
        }
        const limit =
          typeof o.limit === "number" && Number.isFinite(o.limit)
            ? Math.floor(o.limit)
            : undefined;
        return {
          kind: "extension",
          message: { type: "search/preview", requestId, query, limit },
        };
      }
      default:
        break;
    }
  }

  const official = UiFromWebviewMessageSchema.safeParse(raw);
  if (official.success) {
    return { kind: "official", message: official.data };
  }

  return { kind: "invalid", message: official.error.message };
}