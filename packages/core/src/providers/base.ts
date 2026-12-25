import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createInterface } from "node:readline";

import type {
  FileChangeRecord,
  NormalizedSession,
  NormalizedTurn,
  ProviderId,
  QuotaSnapshot,
} from "../types.js";

/** Stats collected while streaming a JSONL file. */
export interface JsonlStreamStats {
  lineCount: number;
  skippedLines: number;
}

/** Callback for each successfully parsed JSON line. */
export type JsonlLineHandler = (
  value: unknown,
  lineNumber: number,
) => void | Promise<void>;

/**
 * Stream a JSONL file line-by-line (never loads the whole file into memory).
 * Malformed lines are skipped; `skippedLines` counts parse failures.
 */
export async function streamJsonlFile(
  filePath: string,
  onLine: JsonlLineHandler,
): Promise<JsonlStreamStats> {
  const stats: JsonlStreamStats = { lineCount: 0, skippedLines: 0 };
  const input = createReadStream(filePath, { encoding: "utf8" });
  const rl = createInterface({ input, crlfDelay: Infinity });

  let lineNumber = 0;
  for await (const line of rl) {
    lineNumber += 1;
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    stats.lineCount += 1;
    try {
      const value: unknown = JSON.parse(trimmed);
      await onLine(value, lineNumber);
    } catch {
      stats.skippedLines += 1;
    }
  }

  return stats;
}

export interface ParseFileOptions {
  /** When false, parsers may omit turn bodies (not used in Wave 1 parsers). */
  includeTurns?: boolean | undefined;
}

export interface ProviderParseResult {
  session: NormalizedSession;
  turns: NormalizedTurn[];
  stats: JsonlStreamStats;
  /** Latest Codex `rate_limits` object serialized, when present. */
  rateLimitsJson?: string | undefined;
  quotaSnapshot?: QuotaSnapshot | undefined;
}

export interface ProviderAdapter {
  readonly id: ProviderId;
  readonly parserVersion: string;
  discoverFiles(roots?: string[]): Promise<string[]>;
  parseFile(
    filePath: string,
    options?: ParseFileOptions,
  ): Promise<ProviderParseResult>;
  buildResumeCommand(session: Pick<NormalizedSession, "rawId" | "provider">): string;
  extractFileChanges?(
    turns: NormalizedTurn[],
    session?: Pick<NormalizedSession, "cwd">,
  ): FileChangeRecord[];
}

export async function fileStatOrThrow(filePath: string): Promise<{
  size: number;
  mtimeMs: number;
  birthtimeMs: number;
  mtimeIso: string;
}> {
  const st = await stat(filePath);
  return {
    size: st.size,
    mtimeMs: st.mtimeMs,
    birthtimeMs: st.birthtimeMs,
    mtimeIso: st.mtime.toISOString(),
  };
}