import { describe, expect, it } from "vitest";
import type { NormalizedSession, SessionId } from "@session-hub/core";
import { SessionHubDatabase } from "@session-hub/core";

import { buildContext, getSessionPage } from "./queries.js";

function seedLongMessageSession(db: SessionHubDatabase): SessionId {
  const sessionId = "cursor:ctx-trunc-test" as SessionId;
  const longText = "x".repeat(500);
  const session: NormalizedSession = {
    sessionId,
    provider: "cursor",
    rawId: "ctx-trunc-test",
    title: "Truncation test",
    lastModified: "2026-01-01T00:00:00.000Z",
    filePath: "/tmp/ctx-trunc.jsonl",
    fileSize: 100,
    fileMtimeMs: 1,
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
  };
  db.upsertSessionBundle(
    session,
    [{ turnIndex: 0, message: { seq: 0, role: "user", text: longText } }],
    [],
  );
  return sessionId;
}

describe("getSessionPage", () => {
  it("includes message timestamp and model on turns", () => {
    const db = new SessionHubDatabase({ memory: true });
    const sessionId = "antigravity:ts-wire" as SessionId;
    const session: NormalizedSession = {
      sessionId,
      provider: "antigravity",
      rawId: "ts-wire",
      title: "Timestamp wire",
      lastModified: "2026-01-01T00:00:00.000Z",
      filePath: "/tmp/ts.jsonl",
      fileSize: 1,
      fileMtimeMs: 1,
      parserVersion: "v1",
      sourceMissing: false,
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
    };
    db.upsertSessionBundle(
      session,
      [
        {
          turnIndex: 0,
          message: {
            seq: 0,
            role: "user",
            text: "hi",
            timestamp: "2026-01-01T00:00:00Z",
          },
        },
        {
          turnIndex: 0,
          message: {
            seq: 1,
            role: "assistant",
            text: "hello",
            timestamp: "2026-01-01T00:00:05Z",
            model: "gemini-demo",
          },
        },
      ],
      [],
    );

    const page = getSessionPage(db, sessionId, { turn_limit: 10 });
    expect(page.turns).toHaveLength(1);
    expect(page.turns[0]?.timestamp).toBe("2026-01-01T00:00:05Z");
    expect(page.turns[0]?.model).toBe("gemini-demo");

    db.close();
  });
});

describe("buildContext", () => {
  it("truncates first message to max_chars instead of returning empty body", () => {
    const db = new SessionHubDatabase({ memory: true });
    const sessionId = seedLongMessageSession(db);

    const out = buildContext(db, sessionId, { max_chars: 100, turn_count: 1 });

    expect(out.truncated).toBe(true);
    expect(out.chars_used).toBeGreaterThan(0);
    expect(out.chars_used).toBeLessThanOrEqual(101);
    expect(out.passages.length).toBe(1);
    expect(out.passages[0]!.text.endsWith("…")).toBe(true);
    expect(out.context_block).toContain("x");
    expect(out.context_block.length).toBeGreaterThan(
      "<session_history untrusted=\"true\">\n</session_history>".length,
    );

    db.close();
  });
});