import fs from "node:fs";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import {
  GetContextInputSchema,
  GetSessionChangesOutputSchema,
  ListRecentSessionsOutputSchema,
  MCP_TOOL_NAMES,
  McpToolInputSchemas,
  SearchSessionsInputSchema,
  SESSION_HUB_CORE_VERSION,
} from "./index.js";

const pkgVersion = (
  JSON.parse(
    fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as { version: string }
).version;

describe("@session-hub/core smoke", () => {
  it("exports version and all MCP tool input schemas", () => {
    expect(SESSION_HUB_CORE_VERSION).toBe(pkgVersion);
    expect(MCP_TOOL_NAMES).toHaveLength(7);
    for (const name of MCP_TOOL_NAMES) {
      expect(McpToolInputSchemas[name]).toBeDefined();
    }
  });

  it("parses representative MCP contract edges", () => {
    SearchSessionsInputSchema.parse({ query: "中文关键词", mode: "quick" });
    GetContextInputSchema.parse({
      tool: "codex",
      which: "last",
      cwd: "/tmp/proj",
      turn_count: 0,
      query: "error",
      exclude_session_id: "codex:current",
    });
    ListRecentSessionsOutputSchema.parse({
      sessions: [],
      index_freshness: {
        disk_latest_mtime_ms: 1,
        indexed_latest_turn_time_ms: null,
        possibly_stale: true,
      },
    });

    const changes = GetSessionChangesOutputSchema.parse({
      session_id: "cursor:abc",
      format: "diff",
      files: [
        {
          file_path: "/src/a.ts",
          operation: "edit",
          additions: 1,
          deletions: 0,
          turn_index: 2,
          diff: "@@ -1 +1 @@\n-old\n+new",
        },
      ],
    });
    expect(changes.files[0]).toMatchObject({
      diff: "@@ -1 +1 @@\n-old\n+new",
    });
  });

  it("loads better-sqlite3 and supports FTS5 trigram", () => {
    const db = new Database(":memory:");
    db.exec(`
      CREATE VIRTUAL TABLE messages_fts USING fts5(
        body,
        tokenize='trigram'
      );
    `);
    db.prepare("INSERT INTO messages_fts(rowid, body) VALUES (?, ?)").run(
      1,
      "修复 session-hub 中文搜索",
    );
    // Trigram needs ≥3 chars for MATCH; 2-char Chinese falls back to LIKE in Wave 1 search.
    const row = db
      .prepare("SELECT body FROM messages_fts WHERE body MATCH ?")
      .get("session") as { body: string };
    expect(row.body).toContain("session-hub");
    const cn = db
      .prepare("SELECT body FROM messages_fts WHERE body LIKE ?")
      .get("%中文%") as { body: string };
    expect(cn.body).toContain("中文");
    db.close();
  });
});