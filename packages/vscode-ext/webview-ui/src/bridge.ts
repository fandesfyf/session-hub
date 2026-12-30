/**
 * VS Code extension host ↔ webview UI postMessage bridge.
 * Message shapes follow `packages/core/src/contracts/webview.ts`.
 *
 * T3-A 联调扩展（宿主应转发到 daemon / VS Code 命令，尚未写入 core zod）：
 * - Webview → Host: `usage/fetch`, `changes/load`, `host/resume`, `host/export`, `host/archive`, `host/rename`
 * - Host → Webview: `changes/detail`（payloadJson = GetSessionChangesOutput）
 */

import type { ProviderId, SessionId } from "./types.js";

// --- Official protocol (webview.ts) ---

export type WebviewToUiMessage =
  | {
      type: "ready";
      requestId?: string;
      daemonConnected: boolean;
      mode?: import("./types.js").WebviewLayoutMode;
      locale?: string;
    }
  | {
      type: "sessions/list";
      requestId?: string;
      sessions: import("./types.js").SessionAnchor[];
      possiblyStale: boolean;
      /** Total sessions in index when known (T3-A optional). */
      totalCount?: number;
      currentWorkspace?: string;
      facets?: import("./types.js").SessionListFacets;
      append?: boolean;
      hasMore?: boolean;
      nextOffset?: number;
    }
  | {
      type: "search/results";
      requestId?: string;
      query: string;
      mode: "quick" | "deep";
      sessions: import("./types.js").SessionAnchor[];
      hint?: string;
      nextCursor?: string;
    }
  | {
      type: "search/preview-results";
      requestId?: string;
      query: string;
      sessions: import("./types.js").SessionAnchor[];
    }
  | {
      type: "session/detail";
      requestId?: string;
      sessionId: SessionId;
      title: string;
      turnsJson: string;
      truncated?: boolean;
      metaJson?: string;
    }
  | {
      type: "timeline/file";
      requestId?: string;
      fileQuery: string;
      sessions: Array<{
        session_id: SessionId;
        title: string;
        provider: ProviderId;
        change_count: number;
        last_modified: string;
      }>;
    }
  | { type: "usage/dashboard"; requestId?: string; payloadJson: string }
  | {
      type: "ui/navigate";
      requestId?: string;
      view: "detail" | "search" | "timeline" | "diff" | "dashboard" | "setup" | "agents";
      sessionId?: SessionId;
      turn?: number;
    }
  | { type: "host/refresh"; requestId?: string }
  | {
      type: "index/status";
      requestId?: string;
      state: import("./types.js").BgIndexerUiState;
      pauseReason?: "high_load" | "manual_reindex";
      scanned: number;
      total: number;
      indexed: number;
      loadRatio?: number;
    }
  | { type: "error"; requestId?: string; message: string; code?: string }
  | { type: "ui/toast"; requestId?: string; message: string };

export type UiFromWebviewMessage =
  | { type: "init"; requestId?: string }
  | {
      type: "sessions/list";
      requestId?: string;
      cwd?: string;
      tool?: ProviderId;
      model?: string;
      limit?: number;
    }
  | {
      type: "search";
      requestId?: string;
      query: string;
      mode?: "quick" | "deep";
      cursor?: string;
      tool?: ProviderId;
      cwd?: string;
    }
  | {
      type: "session/open";
      requestId?: string;
      sessionId: SessionId;
      turn?: number;
    }
  | { type: "timeline/open"; requestId?: string; file: string; limit?: number }
  | {
      type: "search/preview";
      requestId?: string;
      query: string;
      limit?: number;
    }
  | {
      type: "apply/preview";
      requestId?: string;
      sessionId: SessionId;
      turnIndex: number;
      filePath: string;
      action: "apply" | "undo" | "reapply";
    }
  | {
      type: "meta";
      requestId?: string;
      sessionId: SessionId;
      action: "pin" | "unpin" | "hide" | "unhide" | "rename" | "delete";
      customTitle?: string;
    };

/** Extension messages proposed for T3-A (webview-ui sends; host handles). */
export type UiExtensionMessage =
  | {
      type: "usage/fetch";
      requestId?: string;
      timeframe?: "7d" | "30d" | "all";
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
  | {
      type: "host/copy-text";
      requestId?: string;
      text: string;
      label?: string;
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
      target: import("./types.js").SetupInstallTarget;
    }
  | {
      type: "setup/remove-mcp";
      requestId?: string;
      target: import("./types.js").SetupInstallTarget;
    }
  | {
      type: "setup/install-skill";
      requestId?: string;
      target: import("./types.js").SetupInstallTarget;
      skillId?: import("./types.js").BundledSkillId;
    }
  | {
      type: "setup/remove-skill";
      requestId?: string;
      target: import("./types.js").SetupInstallTarget;
      skillId: import("./types.js").BundledSkillId;
    }
  | {
      type: "setup/install-all";
      requestId?: string;
    }
  | { type: "daemon/restart"; requestId?: string }
  | { type: "daemon/update"; requestId?: string }
  | { type: "daemon/uninstall"; requestId?: string }
  | { type: "daemon/reconnect"; requestId?: string }
  | {
      type: "setup/switch-shub";
      requestId?: string;
      mode: "dev" | "release" | "auto";
    }
  | { type: "agents/scan"; requestId?: string }
  | { type: "host/open-file"; requestId?: string; path: string }
  | { type: "quota/refresh"; requestId?: string; force?: boolean }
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
      type: "panel/open";
      requestId?: string;
      view: import("./types.js").AppView;
      sessionId?: SessionId;
      turn?: number;
    };

export type WebviewExtensionMessage =
  | {
      type: "agents/data";
      requestId?: string;
      payload: import("./types.js").AgentsScanPayload;
    }
  | {
      type: "changes/detail";
      requestId?: string;
      sessionId: SessionId;
      payloadJson: string;
    }
  | {
      type: "setup/status";
      requestId?: string;
      status: import("./types.js").SetupStatusPayload;
    }
  | {
      type: "settings/quota";
      requestId?: string;
      payloadJson: string;
    };

export type OutboundMessage = UiFromWebviewMessage | UiExtensionMessage;
export type InboundMessage = WebviewToUiMessage | WebviewExtensionMessage;

type AcquireVsCodeApi = () => {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
};

export interface VsCodeApi {
  postMessage(message: OutboundMessage): void;
  getState<T>(): T | undefined;
  setState<T>(state: T): void;
}

export type MessageHandler = (message: InboundMessage) => void;

let requestSeq = 0;
export function nextRequestId(): string {
  requestSeq += 1;
  return `req_${requestSeq}`;
}

function isVsCodeWebview(): boolean {
  return typeof (globalThis as { acquireVsCodeApi?: AcquireVsCodeApi }).acquireVsCodeApi ===
    "function";
}

export function createBridge(handlers: { onMessage: MessageHandler }) {
  const listeners = new Set<MessageHandler>();
  listeners.add(handlers.onMessage);

  const mockMode = !isVsCodeWebview();

  let api: VsCodeApi | null = null;
  if (!mockMode) {
    const raw = (globalThis as unknown as { acquireVsCodeApi: AcquireVsCodeApi }).acquireVsCodeApi();
    api = {
      postMessage: (m) => raw.postMessage(m),
      getState: () => raw.getState() as never,
      setState: (s) => raw.setState(s),
    };
  } else {
    api = {
      postMessage: (m) => {
        void import("./mock/host.js").then(({ handleMockMessage }) => {
          handleMockMessage(m, (reply) => {
            for (const h of listeners) h(reply);
          });
        });
      },
      getState: () => undefined,
      setState: () => {},
    };
  }

  const windowListener = (event: MessageEvent) => {
    const data = event.data as InboundMessage;
    if (!data || typeof data !== "object" || !("type" in data)) return;
    for (const h of listeners) h(data);
  };

  window.addEventListener("message", windowListener);

  return {
    api,
    mockMode,
    send: (message: OutboundMessage) => api!.postMessage(message),
    subscribe: (handler: MessageHandler) => {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
    dispose: () => window.removeEventListener("message", windowListener),
  };
}