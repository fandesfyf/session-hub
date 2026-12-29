import {
  parseInclusiveIsoBound,
  lineReferencesToolName,
} from "@session-hub/core";

import { parseTimeframeSince } from "./session-list.js";

export interface SessionScanFilters {
  sinceIso?: string | undefined;
  untilIso?: string | undefined;
  model?: string | undefined;
  has_error?: boolean | undefined;
  tool_name?: string | undefined;
}

export function scanFiltersFromInput(input: {
  timeframe?: string | undefined;
  since?: string | undefined;
  until?: string | undefined;
  model?: string | undefined;
  has_error?: boolean | undefined;
  tool_name?: string | undefined;
}): SessionScanFilters {
  const sinceIso =
    input.since !== undefined
      ? parseInclusiveIsoBound(input.since, "since")
      : input.timeframe
        ? parseTimeframeSince(input.timeframe)
        : undefined;
  const untilIso =
    input.until !== undefined
      ? parseInclusiveIsoBound(input.until, "until")
      : undefined;
  return {
    sinceIso,
    untilIso,
    model: input.model,
    has_error: input.has_error,
    tool_name: input.tool_name,
  };
}

export function lineMatchesToolNameFilter(line: string, toolName: string | undefined): boolean {
  if (!toolName?.trim()) {
    return true;
  }
  return lineReferencesToolName(line, toolName);
}