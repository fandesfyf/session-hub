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

export interface ScanCursor {
  providerId: ProviderId;
  filePath: string;
}

export interface ScanProgress {
  providerId: ProviderId;
  scanned: number;
  total: number;
  indexed: number;
  skipped: number;
  filePath: string;
}

export interface IncrementalScanOptions {
  /** Re-parse every discovered file regardless of mtime / parser_version. */
  full?: boolean | undefined;
  /** Subset of providers; default is all five Wave 1 adapters. */
  providers?: ProviderId[] | undefined;
  /** Per-provider discovery root overrides (e.g. fixtures in tests). */
  roots?: Partial<Record<ProviderId, string[]>> | undefined;
  /** Abort scanning early (e.g. shutdown or manual reindex preemption). */
  signal?: AbortSignal | undefined;
  /** Checked between files; returning true pauses cleanly and returns nextCursor. */
  shouldPause?: (() => boolean | Promise<boolean>) | undefined;
  /** Resume after this provider/file cursor from a previous paused pass. */
  resumeCursor?: ScanCursor | undefined;
  /** Yield to the event loop every N files (default 25 when cooperative mode is used). */
  yieldEvery?: number | undefined;
  /** Optional progress callback for background status reporting. */
  onProgress?: ((progress: ScanProgress) => void) | undefined;
}

export interface IncrementalScanSummary {
  scanned: number;
  indexed: number;
  skipped: number;
  errors: number;
  durationMs: number;
  paused?: boolean | undefined;
  nextCursor?: ScanCursor | undefined;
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

const yieldToEventLoop = () => new Promise<void>((resolve) => setImmediate(resolve));

/**
 * Discover provider JSONL files, incrementally parse, and upsert into SQLite.
 */
/**
 * Incremental fast path: stat and index a single changed session file without
 * walking the entire provider directory tree.
 */
export async function indexSingleSessionFile(
  db: SessionHubDatabase,
  providerId: ProviderId,
  filePath: string,
): Promise<"indexed" | "skipped" | "error"> {
  const adapter = getProviderAdapter(providerId);
  if (!adapter) {
    return "skipped";
  }
  let mtimeMs = 0;
  let fileSize = 0;
  try {
    const st = await stat(filePath);
    if (!st.isFile()) {
      return "skipped";
    }
    mtimeMs = Math.trunc(st.mtimeMs);
    fileSize = st.size;
  } catch {
    return "skipped";
  }
  if (!db.shouldReindex(filePath, mtimeMs, fileSize, adapter.parserVersion)) {
    return "skipped";
  }
  if (db.isFilePathTombstoned(filePath)) {
    return "skipped";
  }
  try {
    const result = await adapter.parseFile(filePath);
    if (db.isSessionDeleted(result.session.sessionId)) {
      return "skipped";
    }
    const cwd =
      result.session.cwd ??
      result.session.canonicalProjectPath ??
      result.session.projectPath;
    const rawChanges = fileChangesFromTurns(adapter, result.turns, cwd ?? undefined);
    const fileChanges = normalizeFileChanges(rawChanges, cwd ?? undefined);
    const messages = turnsToIndexedMessages(result.turns);
    db.upsertSessionBundle(result.session, messages, fileChanges);
    if (result.quotaSnapshot) {
      db.recordQuotaSnapshot(result.quotaSnapshot);
    }
    return "indexed";
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    if (!/database (?:table )?is locked|SQLITE_BUSY/i.test(reason)) {
      db.recordSkip(filePath, mtimeMs, reason, adapter.parserVersion);
    }
    return "error";
  }
}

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

  const cooperative =
    options?.signal !== undefined ||
    options?.shouldPause !== undefined ||
    options?.yieldEvery !== undefined;
  const yieldEvery = options?.yieldEvery ?? (cooperative ? 25 : 0);

  // Discover deterministically so pause/resume cursors stay aligned.
  const discovered: Array<{ adapter: ProviderAdapter; files: string[] }> = [];
  let totalFiles = 0;
  for (const adapter of adapters) {
    const roots = options?.roots?.[adapter.id];
    const files = (await adapter.discoverFiles(roots)).slice().sort();
    discovered.push({ adapter, files });
    totalFiles += files.length;
  }

  let skippingResume = options?.resumeCursor !== undefined;
  let paused = false;
  let nextCursor: ScanCursor | undefined;
  let filesSinceYield = 0;

  outer: for (const { adapter, files } of discovered) {
    for (const filePath of files) {
      if (skippingResume) {
        if (
          adapter.id === options!.resumeCursor!.providerId &&
          filePath === options!.resumeCursor!.filePath
        ) {
          skippingResume = false;
        }
        scanned += 1;
        allSeenFilePaths.push(filePath);
        continue;
      }

      if (options?.signal?.aborted) {
        paused = true;
        break outer;
      }
      if (options?.shouldPause && (await options.shouldPause())) {
        paused = true;
        break outer;
      }

      scanned += 1;
      allSeenFilePaths.push(filePath);
      nextCursor = { providerId: adapter.id, filePath };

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
        options?.onProgress?.({
          providerId: adapter.id,
          scanned,
          total: totalFiles,
          indexed,
          skipped,
          filePath,
        });
        if (yieldEvery > 0 && ++filesSinceYield >= yieldEvery) {
          filesSinceYield = 0;
          await yieldToEventLoop();
        }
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
        // Never permanently skip files due to transient SQLite lock/busy contention.
        if (!/database (?:table )?is locked|SQLITE_BUSY/i.test(reason)) {
          db.recordSkip(filePath, mtimeMs, reason, adapter.parserVersion);
        }
      }

      options?.onProgress?.({
        providerId: adapter.id,
        scanned,
        total: totalFiles,
        indexed,
        skipped,
        filePath,
      });

      if (cooperative) {
        filesSinceYield = 0;
        await yieldToEventLoop();
      }
    }
  }

  if (diskLatestMtimeMs > 0) {
    db.setDiskLatestMtimeMs(diskLatestMtimeMs);
  }
  // Never mark missing sources on a paused/partial scan.
  if (!paused && options?.resumeCursor === undefined) {
    db.markMissingSources(allSeenFilePaths);
  }

  return {
    scanned,
    indexed,
    skipped,
    errors,
    durationMs: Date.now() - started,
    ...(paused ? { paused: true, nextCursor } : {}),
  };
}