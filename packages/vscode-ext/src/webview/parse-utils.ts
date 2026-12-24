import { ProviderIdSchema } from "@session-hub/core";

import type { InstallTarget } from "../lib/shub-cli.js";

export type PanelView = "detail" | "search" | "diff" | "dashboard" | "setup" | "agents";

export function parseInstallTarget(raw: unknown): InstallTarget | undefined {
  if (raw === "all" || raw === "cursor" || raw === "claude" || raw === "codex") {
    return raw;
  }
  return undefined;
}

export function parsePanelView(raw: unknown): PanelView | undefined {
  if (
    raw === "detail" ||
    raw === "search" ||
    raw === "diff" ||
    raw === "dashboard" ||
    raw === "setup" ||
    raw === "agents" ||
    raw === "session"
  ) {
    return raw === "session" ? "detail" : raw;
  }
  return undefined;
}

export function parseProviderId(raw: unknown) {
  if (typeof raw !== "string") {
    return undefined;
  }
  const p = ProviderIdSchema.safeParse(raw);
  return p.success ? p.data : undefined;
}