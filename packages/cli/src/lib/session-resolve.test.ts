import { describe, expect, it } from "vitest";
import type { SessionId } from "@session-hub/core";
import { SessionHubDatabase } from "@session-hub/core";

import { findLastSession } from "./session-resolve.js";

describe("findLastSession", () => {
  it("skips sessions with zero messages", () => {
    const db = new SessionHubDatabase({ memory: true });
    const emptyId = "codex:empty" as SessionId;
    const realId = "codex:real" as SessionId;

    db.upsertSessionBundle(
      {
        sessionId: emptyId,
        provider: "codex",
        rawId: "empty",
        title: "empty",
        lastModified: "2026-03-02T00:00:00.000Z",
        filePath: "/tmp/e.jsonl",
        fileSize: 0,
        fileMtimeMs: 0,
        parserVersion: "v1",
        sourceMissing: true,
        userMessages: 0,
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
      [],
      [],
    );

    db.upsertSessionBundle(
      {
        sessionId: realId,
        provider: "codex",
        rawId: "real",
        title: "real",
        lastModified: "2026-03-01T00:00:00.000Z",
        filePath: "/tmp/r.jsonl",
        fileSize: 0,
        fileMtimeMs: 0,
        parserVersion: "v1",
        sourceMissing: true,
        userMessages: 1,
        aiMessages: 1,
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

    const pick = findLastSession(db, { tool: "codex" });
    expect(pick).toBe(realId);
    db.close();
  });
});