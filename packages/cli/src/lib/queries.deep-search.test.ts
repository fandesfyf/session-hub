import { describe, expect, it } from "vitest";
import type { SessionId } from "@session-hub/core";
import { SessionHubDatabase } from "@session-hub/core";

import { searchSessions } from "./queries.js";

describe("searchDeep deduplication", () => {
  it("returns one row per session when multiple messages match", () => {
    const db = new SessionHubDatabase({ memory: true });
    const sessionId = "cursor:dup-deep" as SessionId;
    db.upsertSessionBundle(
      {
        sessionId,
        provider: "cursor",
        rawId: "dup-deep",
        title: "needle title",
        lastModified: "2026-02-01T00:00:00.000Z",
        filePath: "/tmp/x.jsonl",
        fileSize: 0,
        fileMtimeMs: 0,
        parserVersion: "v1",
        sourceMissing: true,
        userMessages: 2,
        aiMessages: 2,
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
      [
        { turnIndex: 0, message: { seq: 0, role: "user", text: "needle alpha" } },
        { turnIndex: 1, message: { seq: 1, role: "assistant", text: "needle beta" } },
        { turnIndex: 2, message: { seq: 2, role: "user", text: "needle gamma" } },
      ],
      [],
    );

    const out = searchSessions(db, {
      query: "needle",
      mode: "deep",
      limit: 10,
    });

    expect(out.sessions).toHaveLength(1);
    expect(out.sessions[0]?.session_id).toBe(sessionId);
    db.close();
  });

  it("rejects limit 0", () => {
    const db = new SessionHubDatabase({ memory: true });
    expect(() =>
      searchSessions(db, { query: "x", mode: "quick", limit: 0 }),
    ).toThrow(/positive integer/);
    db.close();
  });
});