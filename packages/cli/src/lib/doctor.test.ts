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
});