import { describe, expect, it } from "vitest";

import { IndexFreshnessSchema } from "../contracts/common.js";

import { SessionHubDatabase } from "./database.js";
import { normalizeFileMtimeMs } from "./mtime.js";
import type { SessionId } from "../types.js";

describe("normalizeFileMtimeMs", () => {
  it("truncates fractional Linux stat mtimeMs to integers", () => {
    expect(normalizeFileMtimeMs(1_700_000_000_123.456)).toBe(1_700_000_000_123);
  });
});

describe("index freshness integers", () => {
  it("returns freshness wire values that satisfy IndexFreshnessSchema after float mtimes in DB", () => {
    const db = new SessionHubDatabase({ memory: true });
    const sessionId = "codex:float-mtime" as SessionId;
    const floatMtime = 1_800_000_000_000.789;
    db.upsertSessionBundle(
      {
        sessionId,
        provider: "codex",
        rawId: "float-mtime",
        title: "t",
        lastModified: new Date(floatMtime).toISOString(),
        filePath: "/tmp/float.jsonl",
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
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "hi" } }],
      [],
    );
    db.getRawDb()
      .prepare("UPDATE sessions SET file_mtime_ms = ? WHERE session_id = ?")
      .run(floatMtime, sessionId);

    const fresh = db.getIndexFreshness(floatMtime);
    const wire = {
      disk_latest_mtime_ms: fresh.diskLatestMtimeMs,
      indexed_latest_turn_time_ms: fresh.indexedLatestTurnTimeMs,
      possibly_stale: fresh.possiblyStale,
      last_scan_at: fresh.lastScanAt,
    };
    expect(IndexFreshnessSchema.safeParse(wire).success).toBe(true);
    expect(wire.indexed_latest_turn_time_ms).toBe(Math.trunc(floatMtime));
    db.close();
  });
});