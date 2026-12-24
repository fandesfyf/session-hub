import { describe, expect, it } from "vitest";

import { IndexFreshnessSchema, SessionHubDatabase } from "@session-hub/core";

import { toWireAnchor, toWireFreshness } from "./wire.js";

describe("toWireAnchor", () => {
  it("includes message_count and index stats", () => {
    const wire = toWireAnchor({
      sessionId: "codex:abc",
      provider: "codex",
      title: "t",
      lastModified: "2026-01-01T00:00:00Z",
      userMessages: 2,
      aiMessages: 3,
      filesChanged: 4,
      fileSize: 99,
    });
    expect(wire.message_count).toBe(5);
    expect(wire.files_changed).toBe(4);
    expect(wire.file_size).toBe(99);
  });
});

describe("toWireFreshness", () => {
  it("produces integers for fractional indexed file mtimes", () => {
    const db = new SessionHubDatabase({ memory: true });
    const floatMtime = 1_700_111_222_333.99;
    db.upsertSessionBundle(
      {
        sessionId: "codex:wire-fresh",
        provider: "codex",
        rawId: "wire-fresh",
        title: "t",
        lastModified: new Date(floatMtime).toISOString(),
        filePath: "/tmp/w.jsonl",
        fileSize: 1,
        fileMtimeMs: floatMtime,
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
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "x" } }],
      [],
    );
    const wire = toWireFreshness(db.getIndexFreshness(floatMtime));
    expect(IndexFreshnessSchema.safeParse(wire).success).toBe(true);
    db.close();
  });
});