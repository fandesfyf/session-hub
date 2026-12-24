import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import Database from "better-sqlite3";
import {
  SCHEMA_VERSION,
  getDefaultProviders,
  resolveDbPath,
  resolvePricingTable,
  type SessionHubDatabase,
} from "@session-hub/core";

export interface DoctorReport {
  providers: Array<{
    id: string;
    roots: string[];
    exists: boolean[];
    file_count: number;
  }>;
  database: {
    path: string;
    size_bytes: number;
    session_count: number;
    skipped_file_count: number;
    source_missing_count: number;
    schema_version: string;
  };
  pricing: {
    version: string;
    updated_at?: string | undefined;
  };
  better_sqlite3: { ok: boolean; error?: string | undefined };
  health: "ok" | "degraded" | "error";
  notes: string[];
}

export async function runDoctor(db: SessionHubDatabase): Promise<DoctorReport> {
  const notes: string[] = [];
  const providers = await Promise.all(
    getDefaultProviders().map(async (p) => {
      const files = await p.discoverFiles();
      const roots = defaultRootsForProvider(p.id);
      return {
        id: p.id,
        roots,
        exists: roots.map((r) => fs.existsSync(r)),
        file_count: files.length,
      };
    }),
  );

  const dbPath = resolveDbPath();
  let size = 0;
  try {
    size = fs.statSync(dbPath).size;
  } catch {
    notes.push("Database file not found yet; run shub reindex.");
  }

  const raw = db.getRawDb();
  const sessionCount = (
    raw.prepare("SELECT COUNT(*) AS c FROM sessions").get() as { c: number }
  ).c;
  const skipped = (
    raw.prepare("SELECT COUNT(*) AS c FROM index_skips").get() as { c: number }
  ).c;
  const sourceMissing = (
    raw
      .prepare(
        `SELECT COUNT(*) AS c FROM sessions
         WHERE source_missing = 1 AND parser_version != 'import'`,
      )
      .get() as { c: number }
  ).c;

  let sqliteOk = true;
  let sqliteErr: string | undefined;
  try {
    const probe = new Database(":memory:");
    probe.prepare("SELECT 1").get();
    probe.close();
  } catch (e) {
    sqliteOk = false;
    sqliteErr = e instanceof Error ? e.message : String(e);
  }

  const pricing = resolvePricingTable();
  const freshness = db.getIndexFreshness();
  let health: DoctorReport["health"] = "ok";
  if (!sqliteOk) {
    health = "error";
  } else if (freshness.possiblyStale || sourceMissing > 0) {
    health = "degraded";
  }

  if (freshness.possiblyStale) {
    notes.push("Index may be stale vs disk mtimes; run shub reindex.");
  }

  return {
    providers,
    database: {
      path: dbPath,
      size_bytes: size,
      session_count: sessionCount,
      skipped_file_count: skipped,
      source_missing_count: sourceMissing,
      schema_version: String(SCHEMA_VERSION),
    },
    pricing: {
      version: pricing.version,
      updated_at: pricing.updatedAt,
    },
    better_sqlite3: { ok: sqliteOk, error: sqliteErr },
    health,
    notes,
  };
}

function defaultRootsForProvider(id: string): string[] {
  const home = os.homedir();
  switch (id) {
    case "cursor":
      return [path.join(home, ".cursor", "projects")];
    case "codex":
      return [path.join(home, ".codex", "sessions")];
    case "claude":
      return [path.join(home, ".claude", "projects")];
    case "antigravity":
      return [
        path.join(home, ".gemini", "antigravity", "brain"),
        path.join(home, ".gemini", "antigravity-cli", "brain"),
      ];
    case "grok":
      return [path.join(home, ".grok", "sessions")];
    default:
      return [];
  }
}