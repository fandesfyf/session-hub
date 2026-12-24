import { stat } from "node:fs/promises";

import type { SessionHubDatabase } from "./db/database.js";
import type { IndexedMessage } from "./db/database.js";
import {
  ALL_PROVIDERS,
  getProviderAdapter,
  type ProviderAdapter,
} from "./providers/index.js";
import { normalizeFileMtimeMs } from "./db/mtime.js";
import { normalizeFilePath } from "./services/paths.js";
import type { FileChangeRecord, NormalizedTurn, ProviderId } from "./types.js";

export interface IncrementalScanOptions {
  /** Re-parse every discovered file regardless of mtime / parser_version. */
  full?: boolean | undefined;
  /** Subset of providers; default is all five Wave 1 adapters. */
  providers?: ProviderId[] | undefined;
  /** Per-provider discovery root overrides (e.g. fixtures in tests). */
  roots?: Partial<Record<ProviderId, string[]>> | undefined;
}

export interface IncrementalScanSummary {
  scanned: number;
  indexed: number;
  skipped: number;
  errors: number;
  durationMs: number;
}

export function getDefaultProviders(): ProviderAdapter[] {
  return [...ALL_PROVIDERS];
}

function selectProviders(options?: IncrementalScanOptions): ProviderAdapter[] {
  if (!options?.providers?.length) {
    return getDefaultProviders();
  }
  const selected: ProviderAdapter[] = [];
  for (const id of options.providers) {
    const adapter = getProviderAdapter(id);
    if (adapter) {
      selected.push(adapter);
    }
  }
  return selected;
}

function turnsToIndexedMessages(turns: NormalizedTurn[]): IndexedMessage[] {
  const messages: IndexedMessage[] = [];
  for (const turn of turns) {
    if (turn.user) {
      messages.push({ turnIndex: turn.index, message: turn.user });
    }
    if (turn.assistant) {
      messages.push({ turnIndex: turn.index, message: turn.assistant });
    }
  }
  return messages;
}

function fileChangesFromTurns(
  adapter: ProviderAdapter,
  turns: NormalizedTurn[],
  sessionCwd?: string,
): FileChangeRecord[] {
  if (adapter.extractFileChanges) {
    return adapter.extractFileChanges(turns, { cwd: sessionCwd });
  }
  const out: FileChangeRecord[] = [];
  for (const turn of turns) {
    if (turn.fileChanges?.length) {
      out.push(...turn.fileChanges);
    }
  }
  return out;
}

function normalizeFileChanges(
  changes: FileChangeRecord[],
  cwd?: string,
): FileChangeRecord[] {
  const normalized: FileChangeRecord[] = [];
  for (const fc of changes) {
    const filePath = normalizeFilePath(fc.filePath, cwd);
    if (!filePath) {
      continue;
    }
    normalized.push({ ...fc, filePath });
  }
  return normalized;
}

/**
 * Discover provider JSONL files, incrementally parse, and upsert into SQLite.
 */
export async function runIncrementalScan(
  db: SessionHubDatabase,
  options?: IncrementalScanOptions,
): Promise<IncrementalScanSummary> {
  const started = Date.now();
  const adapters = selectProviders(options);
  const allSeenFilePaths: string[] = [];
  let diskLatestMtimeMs = 0;

  let scanned = 0;
  let indexed = 0;
  let skipped = 0;
  let errors = 0;

  for (const adapter of adapters) {
    const roots = options?.roots?.[adapter.id];
    const files = await adapter.discoverFiles(roots);

    for (const filePath of files) {
      scanned += 1;
      allSeenFilePaths.push(filePath);

      let fileSize = 0;
      let mtimeMs = 0;
      try {
        const st = await stat(filePath);
        fileSize = st.size;
        mtimeMs = normalizeFileMtimeMs(st.mtimeMs);
        if (mtimeMs > diskLatestMtimeMs) {
          diskLatestMtimeMs = mtimeMs;
        }
      } catch {
        errors += 1;
        continue;
      }

      const shouldParse =
        options?.full === true ||
        db.shouldReindex(filePath, mtimeMs, fileSize, adapter.parserVersion);

      if (!shouldParse) {
        skipped += 1;
        continue;
      }

      if (db.isFilePathTombstoned(filePath)) {
        skipped += 1;
        continue;
      }

      try {
        const result = await adapter.parseFile(filePath);
        if (db.isSessionDeleted(result.session.sessionId)) {
          skipped += 1;
          continue;
        }
        const cwd =
          result.session.cwd ??
          result.session.canonicalProjectPath ??
          result.session.projectPath;

        const rawChanges = fileChangesFromTurns(
          adapter,
          result.turns,
          cwd ?? undefined,
        );
        const fileChanges = normalizeFileChanges(rawChanges, cwd ?? undefined);
        const messages = turnsToIndexedMessages(result.turns);

        db.upsertSessionBundle(result.session, messages, fileChanges);

        if (result.quotaSnapshot) {
          db.recordQuotaSnapshot(result.quotaSnapshot);
        }

        indexed += 1;
      } catch (err) {
        errors += 1;
        const reason = err instanceof Error ? err.message : String(err);
        db.recordSkip(filePath, mtimeMs, reason, adapter.parserVersion);
      }
    }
  }

  if (diskLatestMtimeMs > 0) {
    db.setDiskLatestMtimeMs(diskLatestMtimeMs);
  }
  db.markMissingSources(allSeenFilePaths);

  return {
    scanned,
    indexed,
    skipped,
    errors,
    durationMs: Date.now() - started,
  };
}