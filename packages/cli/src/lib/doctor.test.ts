import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SessionHubDatabase } from "@session-hub/core";

import { runDoctor } from "./doctor.js";

describe("runDoctor index freshness", () => {
  let db: SessionHubDatabase;

  beforeEach(() => {
    db = new SessionHubDatabase({ memory: true });
  });

  afterEach(() => {
    db.close();
  });

  it("reports health ok when disk latest mtime matches indexed sessions", async () => {
    const mtime = 1_800_000_000_000;
    db.upsertSessionBundle(
      {
        sessionId: "codex:doc-test",
        provider: "codex",
        rawId: "doc-test",
        title: "t",
        lastModified: new Date(mtime).toISOString(),
        filePath: "/tmp/doc-test.jsonl",
        fileSize: 10,
        fileMtimeMs: mtime,
        parserVersion: "v1",
        sourceMissing: false,
        userMessages: 1,
        aiMessages: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        filesChanged: 0,
        totalAdditions: 0,
        totalDeletions: 0,
        pinned: false,
        hidden: false,
        archived: false,
      },
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "hi" } }],
      [],
    );
    db.setDiskLatestMtimeMs(mtime);

    const report = await runDoctor(db);
    expect(report.health).toBe("ok");
    expect(db.getIndexFreshness().possiblyStale).toBe(false);
  });

  it("reports health ok when imported markdown has source_missing but no provider jsonl", async () => {
    db.upsertSessionBundle(
      {
        sessionId: "cursor:imported-md",
        provider: "cursor",
        rawId: "imported-md",
        title: "Imported",
        lastModified: new Date().toISOString(),
        filePath: "/tmp/imported.md",
        fileSize: 20,
        fileMtimeMs: Date.now(),
        parserVersion: "import",
        sourceMissing: false,
        userMessages: 1,
        aiMessages: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        filesChanged: 0,
        totalAdditions: 0,
        totalDeletions: 0,
        pinned: false,
        hidden: false,
        archived: false,
      },
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "x" } }],
      [],
    );
    db.markMissingSources([]);
    expect(db.getSessionById("cursor:imported-md")?.sourceMissing).toBe(false);
    db.getRawDb()
      .prepare("UPDATE sessions SET source_missing = 1 WHERE session_id = ?")
      .run("cursor:imported-md");

    const report = await runDoctor(db);
    expect(report.health).toBe("ok");
    expect(report.database.source_missing_count).toBe(0);
  });
});