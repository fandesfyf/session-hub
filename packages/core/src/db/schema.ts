import type Database from "better-sqlite3";

export const SCHEMA_VERSION = 2;

export function migrate(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      session_id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      raw_id TEXT NOT NULL,
      project_path TEXT,
      canonical_project_path TEXT,
      cwd TEXT,
      title TEXT NOT NULL,
      custom_title TEXT,
      start_time TEXT,
      end_time TEXT,
      last_modified TEXT NOT NULL,
      file_path TEXT NOT NULL UNIQUE,
      file_size INTEGER NOT NULL,
      file_mtime_ms INTEGER NOT NULL,
      parser_version TEXT NOT NULL,
      source_missing INTEGER NOT NULL DEFAULT 0,
      git_branches TEXT,
      models_used TEXT,
      user_messages INTEGER NOT NULL DEFAULT 0,
      ai_messages INTEGER NOT NULL DEFAULT 0,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      cache_read_tokens INTEGER NOT NULL DEFAULT 0,
      cache_creation_tokens INTEGER NOT NULL DEFAULT 0,
      total_cost REAL,
      files_changed INTEGER NOT NULL DEFAULT 0,
      total_additions INTEGER NOT NULL DEFAULT 0,
      total_deletions INTEGER NOT NULL DEFAULT 0,
      pinned INTEGER NOT NULL DEFAULT 0,
      hidden INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      source_file_path TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_last_modified ON sessions(last_modified DESC);
    CREATE INDEX IF NOT EXISTS idx_sessions_file_mtime_ms ON sessions(file_mtime_ms DESC);
    CREATE INDEX IF NOT EXISTS idx_sessions_provider ON sessions(provider);
    CREATE INDEX IF NOT EXISTS idx_sessions_raw_id ON sessions(provider, raw_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_title ON sessions(title);
    CREATE INDEX IF NOT EXISTS idx_sessions_custom_title ON sessions(custom_title);

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      turn_index INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      role TEXT NOT NULL,
      timestamp TEXT,
      text TEXT NOT NULL,
      model TEXT,
      tokens_json TEXT,
      FOREIGN KEY (session_id) REFERENCES sessions(session_id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, turn_index);

    CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
      text,
      session_title,
      project_path,
      tokenize='trigram'
    );

    CREATE TABLE IF NOT EXISTS file_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      turn_index INTEGER NOT NULL,
      file_path TEXT NOT NULL,
      operation TEXT NOT NULL,
      additions INTEGER NOT NULL DEFAULT 0,
      deletions INTEGER NOT NULL DEFAULT 0,
      timestamp TEXT,
      FOREIGN KEY (session_id) REFERENCES sessions(session_id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_file_changes_path ON file_changes(file_path);
    CREATE INDEX IF NOT EXISTS idx_file_changes_session ON file_changes(session_id);

    CREATE TABLE IF NOT EXISTS index_skips (
      file_path TEXT PRIMARY KEY,
      mtime_ms INTEGER NOT NULL,
      reason TEXT NOT NULL,
      parser_version TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS archives (
      session_id TEXT PRIMARY KEY,
      archive_path TEXT NOT NULL,
      archived_at TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      sha256 TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quota_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      window_label TEXT,
      used_pct REAL,
      resets_at TEXT,
      raw_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_quota_provider_time ON quota_snapshots(provider, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS apply_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      turn_index INTEGER NOT NULL,
      file_path TEXT NOT NULL,
      action TEXT NOT NULL,
      before_sha256 TEXT NOT NULL,
      after_sha256 TEXT NOT NULL,
      backup_path TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_apply_history_session ON apply_history(session_id, applied_at DESC);

    CREATE TABLE IF NOT EXISTS deleted_sessions (
      session_id TEXT PRIMARY KEY,
      file_path TEXT,
      deleted_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_deleted_sessions_path ON deleted_sessions(file_path);
  `);

  const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as
    | { value: string }
    | undefined;
  const current = row ? Number.parseInt(row.value, 10) : 0;
  if (current < 2) {
    const sessionCols = db
      .prepare(`PRAGMA table_info(sessions)`)
      .all() as Array<{ name: string }>;
    if (!sessionCols.some((c) => c.name === "source_file_path")) {
      db.exec(`ALTER TABLE sessions ADD COLUMN source_file_path TEXT`);
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS deleted_sessions (
        session_id TEXT PRIMARY KEY,
        file_path TEXT,
        deleted_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_deleted_sessions_path ON deleted_sessions(file_path);
    `);
  }
  if (current < SCHEMA_VERSION) {
    db.prepare(
      "INSERT INTO meta(key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(String(SCHEMA_VERSION));
  }
}