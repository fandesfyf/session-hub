import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NormalizedSession, SessionId } from "../types.js";
import { SCHEMA_VERSION, SessionHubDatabase, escapeFts5Match } from "./index.js";

function makeSession(overrides: Partial<NormalizedSession> & { sessionId: SessionId }): NormalizedSession {
  const base: NormalizedSession = {
    sessionId: overrides.sessionId,
    provider: overrides.sessionId.split(":")[0] as NormalizedSession["provider"],
    rawId: overrides.sessionId.split(":")[1] ?? "id",
    title: "Default title",
    lastModified: "2026-01-15T10:00:00.000Z",
    filePath: `/tmp/${overrides.sessionId.replace(":", "_")}.jsonl`,
    fileSize: 100,
    fileMtimeMs: 1_700_000_000_000,
    parserVersion: "v1",
    sourceMissing: false,
    userMessages: 1,
    aiMessages: 1,
    inputTokens: 10,
    outputTokens: 20,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    filesChanged: 0,
    totalAdditions: 0,
    totalDeletions: 0,
    pinned: false,
    hidden: false,
    archived: false,
  };
  return { ...base, ...overrides };
}

describe("SessionHubDatabase", () => {
  let db: SessionHubDatabase;

  beforeEach(() => {
    db = new SessionHubDatabase({ memory: true });
  });

  afterEach(() => {
    db.close();
  });

  it("migrates schema and records schema_version", () => {
    expect(db.getMeta("schema_version")).toBe(String(SCHEMA_VERSION));
    const tables = db
      .getRawDb()
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
      )
      .all() as { name: string }[];
    const names = tables.map((t) => t.name);
    expect(names).toContain("sessions");
    expect(names).toContain("messages");
    expect(names).toContain("index_skips");
    expect(names).toContain("quota_snapshots");
    expect(names).toContain("apply_history");
  });

  it("skips unchanged files and reindexes on parser_version change", () => {
    const session = makeSession({ sessionId: "codex:abc" });
    db.upsertSessionBundle(
      session,
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "hello" } }],
      [],
    );
    expect(db.shouldReindex(session.filePath, session.fileMtimeMs, session.fileSize, "v1")).toBe(
      false,
    );
    expect(db.shouldReindex(session.filePath, session.fileMtimeMs, session.fileSize, "v2")).toBe(
      true,
    );
    expect(db.shouldReindex(session.filePath, session.fileMtimeMs + 1, session.fileSize, "v1")).toBe(
      true,
    );
  });

  it("records bad files in index_skips", () => {
    const path = "/tmp/bad.jsonl";
    db.recordSkip(path, 42, "parse error", "v1");
    expect(db.shouldSkipKnownBad(path, 42, "v1")).toBe(true);
    expect(db.shouldReindex(path, 42, 1, "v1")).toBe(false);
    expect(db.shouldSkipKnownBad(path, 43, "v1")).toBe(false);
  });

  it("marks source_missing without deleting history", () => {
    const s1 = makeSession({
      sessionId: "cursor:s1",
      filePath: "/a/s1.jsonl",
    });
    const s2 = makeSession({
      sessionId: "cursor:s2",
      filePath: "/a/s2.jsonl",
    });
    db.upsertSessionBundle(s1, [{ turnIndex: 0, message: { seq: 0, role: "user", text: "a" } }], []);
    db.upsertSessionBundle(s2, [{ turnIndex: 0, message: { seq: 0, role: "user", text: "b" } }], []);
    db.markMissingSources(["/a/s1.jsonl"]);
    expect(db.getSessionById("cursor:s1")?.sourceMissing).toBe(false);
    expect(db.getSessionById("cursor:s2")?.sourceMissing).toBe(true);
    expect(db.getSessionMessages("cursor:s2").length).toBe(1);
  });

  it("searchQuick uses FTS for 3+ char and sessions-only match for 2-char", () => {
    const cn = makeSession({
      sessionId: "claude:cn",
      title: "中文会话",
      filePath: "/cn.jsonl",
    });
    db.upsertSessionBundle(
      cn,
      [
        { turnIndex: 0, message: { seq: 0, role: "user", text: "搜索关键词测试内容" } },
        { turnIndex: 0, message: { seq: 1, role: "assistant", text: "其他" } },
      ],
      [],
    );
    const fts = db.searchQuick({ query: "关键词" });
    expect(fts.sessions.some((s) => s.sessionId === "claude:cn")).toBe(true);

    const short = makeSession({
      sessionId: "claude:short",
      title: "修复短词",
      filePath: "/short.jsonl",
    });
    db.upsertSessionBundle(
      short,
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "正文不索引两字" } }],
      [],
    );
    const like = db.searchQuick({ query: "修复" });
    expect(like.sessions.some((s) => s.sessionId === "claude:short")).toBe(true);
  });

  it("returns one anchor per session when multiple messages match", () => {
    const s = makeSession({ sessionId: "codex:multi-hit", filePath: "/multi.jsonl" });
    db.upsertSessionBundle(
      s,
      [
        { turnIndex: 0, message: { seq: 0, role: "user", text: "会话 keyword alpha" } },
        { turnIndex: 1, message: { seq: 0, role: "user", text: "会话 keyword beta" } },
        { turnIndex: 2, message: { seq: 0, role: "user", text: "会话 keyword gamma" } },
      ],
      [],
    );
    const res = db.searchQuick({ query: "keyword" });
    const hits = res.sessions.filter((row) => row.sessionId === "codex:multi-hit");
    expect(hits).toHaveLength(1);
    expect(hits[0]?.preview).toContain("gamma");
  });

  it("finds English error substring via FTS", () => {
    const s = makeSession({ sessionId: "codex:err", filePath: "/err.jsonl" });
    db.upsertSessionBundle(
      s,
      [
        {
          turnIndex: 0,
          message: { seq: 0, role: "assistant", text: "TypeError: undefined is not a function" },
        },
      ],
      [],
    );
    const hit = db.searchQuick({ query: "TypeError" });
    expect(hit.sessions[0]?.sessionId).toBe("codex:err");
  });

  it("does not throw on FTS special characters", () => {
    const s = makeSession({ sessionId: "cursor:spec", filePath: "/spec.jsonl" });
    db.upsertSessionBundle(
      s,
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "needle AND OR NOT test" } }],
      [],
    );
    expect(() => db.searchQuick({ query: 'foo"bar(baz)*' })).not.toThrow();
    expect(escapeFts5Match('foo"bar(baz)*')).not.toContain("*");
  });

  it("resolveSessionId supports namespaced, bare+tool, title, and ambiguity", () => {
    db.upsertSessionBundle(
      makeSession({ sessionId: "codex:raw1", rawId: "raw1", title: "Alpha" }),
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "x" } }],
      [],
    );
    db.upsertSessionBundle(
      makeSession({
        sessionId: "cursor:raw1",
        rawId: "raw1",
        title: "Beta",
        provider: "cursor",
        filePath: "/c.jsonl",
      }),
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "y" } }],
      [],
    );
    db.upsertSessionBundle(
      makeSession({
        sessionId: "claude:dup",
        title: "Duplicate title",
        filePath: "/d1.jsonl",
      }),
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "z" } }],
      [],
    );
    db.upsertSessionBundle(
      makeSession({
        sessionId: "claude:dup2",
        title: "Duplicate title",
        filePath: "/d2.jsonl",
      }),
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "w" } }],
      [],
    );

    expect(db.resolveSessionId("codex:raw1").sessionId).toBe("codex:raw1");
    expect(db.resolveSessionId("raw1", "codex").sessionId).toBe("codex:raw1");

    const bareAmb = db.resolveSessionId("raw1");
    expect(bareAmb.candidates?.length).toBe(2);
    expect(bareAmb.error).toBeTruthy();

    expect(db.resolveSessionId("Alpha").sessionId).toBe("codex:raw1");

    const titleAmb = db.resolveSessionId("Duplicate title");
    expect(titleAmb.candidates?.length).toBe(2);
  });

  it("refreshIfStale throttles and coalesces concurrent scans", async () => {
    vi.useFakeTimers();
    const scan = vi.fn();
    const p1 = db.refreshIfStale(scan, 2000);
    await p1;
    expect(scan).toHaveBeenCalledTimes(1);

    await db.refreshIfStale(scan, 2000);
    expect(scan).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2500);
    const p2 = db.refreshIfStale(scan, 2000);
    const p3 = db.refreshIfStale(scan, 2000);
    await Promise.all([p2, p3]);
    expect(scan).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("round-trips metadata snapshot export/import", () => {
    db.upsertSessionBundle(
      makeSession({
        sessionId: "codex:meta",
        pinned: true,
        customTitle: "Renamed",
        filePath: "/meta.jsonl",
      }),
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "m" } }],
      [],
    );
    const snap = db.exportMetadataSnapshot();
    expect(snap.sessions["codex:meta"]?.pinned).toBe(true);
    expect(snap.sessions["codex:meta"]?.customTitle).toBe("Renamed");

    db.updateSessionMeta("codex:meta", { pinned: false, customTitle: null });
    db.importMetadataSnapshot(snap);
    const row = db.getSessionById("codex:meta");
    expect(row?.pinned).toBe(true);
    expect(row?.customTitle).toBe("Renamed");
  });

  it("records quota_snapshots and apply_history", () => {
    db.recordQuotaSnapshot({
      provider: "codex",
      recordedAt: "2026-01-01T00:00:00Z",
      windowLabel: "5h",
      usedPct: 80,
      rawJson: "{}",
    });
    const q = db.getLatestQuota("codex");
    expect(q?.usedPct).toBe(80);

    db.recordApplyHistory({
      sessionId: "codex:apply",
      turnIndex: 1,
      filePath: "/src/foo.ts",
      action: "apply",
      beforeSha256: "a",
      afterSha256: "b",
      backupPath: "/undo/foo",
      appliedAt: "2026-01-02T00:00:00Z",
    });
    const hist = db.getApplyHistory("codex:apply");
    expect(hist[0]?.action).toBe("apply");
  });

  it("hydrates Codex used_pct from raw_json when the column is NULL", () => {
    db.recordQuotaSnapshot({
      provider: "codex",
      recordedAt: "2026-01-01T00:00:00Z",
      rawJson: JSON.stringify({ primary: { used_percent: 18.5 } }),
    });
    expect(db.getLatestQuota("codex")?.usedPct).toBe(18.5);
  });

  it("creates the parent directory when opening a new db path", () => {
    const dir = path.join(
      os.tmpdir(),
      `session-hub-db-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
    const dbPath = path.join(dir, "nested", "sessions.db");
    const fresh = new SessionHubDatabase({ dbPath });
    fresh.close();
    expect(fs.existsSync(dbPath)).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("indexes file timeline and usage stats", () => {
    const s = makeSession({ sessionId: "cursor:fc", filePath: "/fc.jsonl" });
    db.upsertSessionBundle(s, [{ turnIndex: 0, message: { seq: 0, role: "user", text: "f" } }], [
      {
        filePath: "/home/proj/src/main.ts",
        operation: "edit",
        additions: 2,
        deletions: 1,
        turnIndex: 0,
        timestamp: "2026-01-10T00:00:00Z",
      },
    ]);
    const hits = db.getFileSessions("main.ts");
    expect(hits[0]?.sessionId).toBe("cursor:fc");

    const stats = db.getUsageStats();
    expect(stats.some((r) => r.provider === "cursor")).toBe(true);

    const byModel = db.getModelUsageStats();
    expect(byModel.some((r) => r.model === "unknown" || r.sessionCount > 0)).toBe(
      true,
    );
  });

  it("filters daily activity buckets by from timestamp", () => {
    db.upsertSessionBundle(
      makeSession({
        sessionId: "codex:day-old",
        lastModified: "2020-01-01T00:00:00.000Z",
        inputTokens: 50,
      }),
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "old" } }],
      [],
    );
    db.upsertSessionBundle(
      makeSession({
        sessionId: "codex:day-new",
        lastModified: "2026-06-02T12:00:00.000Z",
        inputTokens: 7,
      }),
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "new" } }],
      [],
    );
    const all = db.getDailyActivityBuckets({});
    const recent = db.getDailyActivityBuckets({ from: "2026-01-01T00:00:00.000Z" });
    const sumSessions = (rows: typeof all) =>
      rows.reduce((n, r) => n + r.session_count, 0);
    expect(sumSessions(all)).toBeGreaterThan(sumSessions(recent));
    expect(sumSessions(recent)).toBe(1);
  });

  it("filters usage stats by from timestamp", () => {
    db.upsertSessionBundle(
      makeSession({
        sessionId: "codex:old",
        lastModified: "2020-01-01T00:00:00.000Z",
        inputTokens: 100,
      }),
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "old" } }],
      [],
    );
    db.upsertSessionBundle(
      makeSession({
        sessionId: "codex:new",
        lastModified: "2026-06-01T00:00:00.000Z",
        inputTokens: 5,
      }),
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "new" } }],
      [],
    );
    const all = db.getUsageStats();
    const codexAll = all.find((r) => r.provider === "codex");
    expect(codexAll?.inputTokens).toBe(105);

    const recent = db.getUsageStats("2026-01-01T00:00:00.000Z");
    const codexRecent = recent.find((r) => r.provider === "codex");
    expect(codexRecent?.inputTokens).toBe(5);
  });

  it("reports index freshness from session file mtimes", () => {
    const mtime = 1_700_000_123_000;
    db.upsertSessionBundle(
      makeSession({ sessionId: "grok:f", filePath: "/f.jsonl", fileMtimeMs: mtime }),
      [
        {
          turnIndex: 0,
          message: {
            seq: 0,
            role: "user",
            text: "t",
            timestamp: "2026-01-01T12:00:00.000Z",
          },
        },
      ],
      [],
    );
    db.setDiskLatestMtimeMs(mtime);
    const status = db.getIndexStatusCounts(0);
    expect(status.sessionCount).toBeGreaterThanOrEqual(0);

    const fresh = db.getIndexFreshness();
    expect(fresh.possiblyStale).toBe(false);
    expect(fresh.indexedLatestTurnTimeMs).toBe(mtime);
  });

  it("preserves pinned and custom_title on re-index upsert", () => {
    const session = makeSession({ sessionId: "claude:meta-persist", filePath: "/m.jsonl" });
    db.upsertSessionBundle(
      session,
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "a" } }],
      [],
    );
    db.updateSessionMeta("claude:meta-persist", {
      pinned: true,
      customTitle: "Pinned title",
    });
    const reindex = makeSession({
      sessionId: "claude:meta-persist",
      filePath: "/m.jsonl",
      title: "Parser title",
      fileMtimeMs: session.fileMtimeMs + 1,
    });
    db.upsertSessionBundle(
      reindex,
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "b" } }],
      [],
    );
    const row = db.getSessionById("claude:meta-persist");
    expect(row?.pinned).toBe(true);
    expect(row?.customTitle).toBe("Pinned title");
    expect(db.getSessionMessages("claude:meta-persist")[0]?.message.text).toBe("b");
  });

  it("tombstones deleted sessions so they are not re-imported by path", () => {
    const session = makeSession({ sessionId: "cursor:gone", filePath: "/gone.jsonl" });
    db.upsertSessionBundle(
      session,
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "x" } }],
      [],
    );
    expect(db.deleteSession("cursor:gone")).toBe(true);
    expect(db.getSessionById("cursor:gone")).toBeUndefined();
    expect(db.isSessionDeleted("cursor:gone")).toBe(true);
    expect(db.isFilePathTombstoned("/gone.jsonl")).toBe(true);
  });
});