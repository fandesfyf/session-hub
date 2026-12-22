import { access } from "node:fs/promises";

import { streamJsonlFile } from "@session-hub/core";
import type { SessionHubDatabase } from "@session-hub/core";

import { compileGrepPattern, lineMatchesDeepQuery, snippetAround } from "./query-match.js";
import {
  decodeOffsetCursor,
  encodeOffsetCursor,
  listSessionsForScan,
  parseTimeframeSince,
  type SessionScanRow,
} from "./session-list.js";

export const DEFAULT_SCAN_TIMEOUT_MS = 10_000;

export async function deepSearchSessions(
  db: SessionHubDatabase,
  params: {
    query: string;
    tool?: import("@session-hub/core").ProviderId | undefined;
    cwd?: string | undefined;
    timeframe?: string | undefined;
    cursor?: string | undefined;
    limit: number;
    timeoutMs?: number | undefined;
  },
): Promise<{
  matched: SessionScanRow[];
  next_cursor?: string | undefined;
  timed_out?: boolean | undefined;
}> {
  const offset = decodeOffsetCursor(params.cursor);
  const sinceIso = params.timeframe ? parseTimeframeSince(params.timeframe) : undefined;
  const deadline = Date.now() + (params.timeoutMs ?? DEFAULT_SCAN_TIMEOUT_MS);
  const matched: SessionScanRow[] = [];
  let scanOffset = offset;
  let timedOut = false;

  while (matched.length < params.limit && Date.now() < deadline) {
    const batch = listSessionsForScan(db, {
      tool: params.tool,
      cwd: params.cwd,
      sinceIso,
      offset: scanOffset,
      limit: 25,
    });
    if (batch.rows.length === 0) {
      break;
    }
    for (const row of batch.rows) {
      if (matched.length >= params.limit) {
        break;
      }
      if (Date.now() >= deadline) {
        timedOut = true;
        break;
      }
      try {
        await access(row.file_path);
      } catch {
        continue;
      }
      let hit = false;
      await streamJsonlFile(row.file_path, (value, _ln) => {
        if (hit) {
          return;
        }
        const line = typeof value === "string" ? value : JSON.stringify(value);
        if (lineMatchesDeepQuery(line, params.query)) {
          hit = true;
        }
      });
      if (hit) {
        matched.push(row);
      }
    }
    scanOffset += batch.rows.length;
    if (!batch.hasMore) {
      break;
    }
    if (timedOut) {
      break;
    }
  }

  const result: {
    matched: SessionScanRow[];
    next_cursor?: string | undefined;
    timed_out?: boolean | undefined;
  } = { matched };
  if (timedOut || matched.length >= params.limit) {
    const more = listSessionsForScan(db, {
      tool: params.tool,
      cwd: params.cwd,
      sinceIso,
      offset: scanOffset,
      limit: 1,
    });
    if (more.rows.length > 0) {
      result.next_cursor = encodeOffsetCursor(scanOffset);
    }
  }
  if (timedOut) {
    result.timed_out = true;
  }
  return result;
}

export async function grepSessionsStream(
  db: SessionHubDatabase,
  params: {
    pattern: string;
    tool?: import("@session-hub/core").ProviderId | undefined;
    cwd?: string | undefined;
    cursor?: string | undefined;
    limit: number;
    timeoutMs?: number | undefined;
  },
): Promise<{
  matches: Array<{
    session_id: string;
    title: string;
    file_path: string;
    line_number?: number | undefined;
    snippet: string;
    last_modified: string;
  }>;
  scanned_files: number;
  timed_out?: boolean | undefined;
  next_cursor?: string | undefined;
}> {
  const offset = decodeOffsetCursor(params.cursor);
  const pattern = compileGrepPattern(params.pattern);
  const deadline = Date.now() + (params.timeoutMs ?? DEFAULT_SCAN_TIMEOUT_MS);
  const matches: Array<{
    session_id: string;
    title: string;
    file_path: string;
    line_number?: number | undefined;
    snippet: string;
    last_modified: string;
  }> = [];
  let scanOffset = offset;
  let scannedFiles = 0;
  let timedOut = false;

  while (matches.length < params.limit && Date.now() < deadline) {
    const batch = listSessionsForScan(db, {
      tool: params.tool,
      cwd: params.cwd,
      offset: scanOffset,
      limit: 20,
    });
    if (batch.rows.length === 0) {
      break;
    }
    for (const row of batch.rows) {
      if (matches.length >= params.limit || Date.now() >= deadline) {
        timedOut = matches.length >= params.limit ? timedOut : Date.now() >= deadline;
        break;
      }
      scannedFiles += 1;
      try {
        await access(row.file_path);
      } catch {
        continue;
      }
      const title = row.custom_title ?? row.title;
      await streamJsonlFile(row.file_path, (value, lineNumber) => {
        if (matches.length >= params.limit) {
          return;
        }
        const raw =
          typeof value === "object" && value !== null
            ? JSON.stringify(value)
            : String(value);
        if (!pattern.test(raw)) {
          return;
        }
        matches.push({
          session_id: row.session_id,
          title,
          file_path: row.file_path,
          line_number: lineNumber,
          snippet: snippetAround(raw),
          last_modified: row.last_modified,
        });
      });
    }
    scanOffset += batch.rows.length;
    if (!batch.hasMore) {
      break;
    }
  }

  const out: {
    matches: typeof matches;
    scanned_files: number;
    timed_out?: boolean | undefined;
    next_cursor?: string | undefined;
  } = {
    matches,
    scanned_files: scannedFiles,
  };
  if (timedOut) {
    out.timed_out = true;
  }
  const more = listSessionsForScan(db, {
    tool: params.tool,
    cwd: params.cwd,
    offset: scanOffset,
    limit: 1,
  });
  if (more.rows.length > 0 && (timedOut || matches.length >= params.limit)) {
    out.next_cursor = encodeOffsetCursor(scanOffset);
  }
  return out;
}