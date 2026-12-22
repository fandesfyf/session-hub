import { describe, expect, it } from "vitest";
import type { NormalizedSession, SessionId } from "@session-hub/core";
import { SessionHubDatabase } from "@session-hub/core";

import { buildContext } from "./queries.js";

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