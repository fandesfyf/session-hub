import type { SessionId } from "@session-hub/core";

import type { PanelView } from "./parse-utils.js";
import type { SessionHubPanelOptions } from "./panel.js";

export function panelOptionsFromView(
  view: PanelView,
  sessionId?: SessionId,
  turn?: number,
): SessionHubPanelOptions {
  switch (view) {
    case "detail":
      return { page: "detail", sessionId, turn };
    case "search":
      return { page: "search" };
    case "diff":
      return { page: "diff" };
    case "dashboard":
      return { page: "dashboard" };
    case "setup":
      return { page: "setup" };
    case "agents":
      return { page: "agents" };
    default:
      return {};
  }
}

export function navigateMessageForOptions(
  options: SessionHubPanelOptions,
): { view: PanelView; sessionId?: SessionId; turn?: number } {
  if (options.sessionId) {
    return { view: "detail", sessionId: options.sessionId, turn: options.turn };
  }
  switch (options.page) {
    case "search":
      return { view: "search" };
    case "dashboard":
      return { view: "dashboard" };
    case "diff":
      return { view: "diff" };
    case "setup":
      return { view: "setup" };
    case "agents":
      return { view: "agents" };
    case "session":
    case "detail":
      return { view: "detail" };
    default:
      return { view: "detail" };
  }
}