import { describe, expect, it } from "vitest";
import { type SessionId, SessionHubDatabase } from "@session-hub/core";

import { getSessionFacets, listSessions, searchSessions } from "./queries.js";

describe("listSessions facets and offset", () => {
  it("returns total_count, facets, and paginates with offset", () => {
    const db = new SessionHubDatabase({ memory: true });
    for (let i = 0; i < 5; i++) {
      const id = `cursor:facet-${i}` as SessionId;
      db.upsertSessionBundle(
        {
          sessionId: id,
          provider: "cursor",
          rawId: `facet-${i}`,
          title: `Facet ${i}`,
          lastModified: `2026-01-0${i + 1}T00:00:00.000Z`,
          filePath: `/tmp/facet-${i}.jsonl`,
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
          modelsUsed: ["gpt-test"] as string[],
        },
        [],
        [],
      );
    }

    const page1 = listSessions(db, { limit: 2, offset: 0 });
    expect(page1.sessions).toHaveLength(2);
    expect(page1.total_count).toBe(5);
    expect(page1.has_more).toBe(true);
    expect(page1.next_offset).toBe(2);
    expect(page1.facets.total_sessions).toBe(5);
    expect(page1.facets.by_provider.cursor?.count).toBe(5);

    const facets = getSessionFacets(db);
    expect(facets.by_provider.cursor?.models["gpt-test"]).toBe(5);

    db.close();
  });

  it("returns by_project counts from full database", () => {
    const db = new SessionHubDatabase({ memory: true });
    db.upsertSessionBundle(
      {
        sessionId: "cursor:p1" as SessionId,
        provider: "cursor",
        rawId: "p1",
        title: "A",
        lastModified: "2026-01-01T00:00:00.000Z",
        filePath: "/tmp/p1.jsonl",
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
        cwd: "/home/user/work/session-hub",
      },
      [],
      [],
    );
    db.upsertSessionBundle(
      {
        sessionId: "cursor:p2" as SessionId,
        provider: "cursor",
        rawId: "p2",
        title: "B",
        lastModified: "2026-01-02T00:00:00.000Z",
        filePath: "/tmp/p2.jsonl",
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
        cwd: "/home/user/work/session-hub",
      },
      [],
      [],
    );
    db.upsertSessionBundle(
      {
        sessionId: "codex:other" as SessionId,
        provider: "codex",
        rawId: "other",
        title: "C",
        lastModified: "2026-01-03T00:00:00.000Z",
        filePath: "/tmp/other.jsonl",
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
        cwd: "/home/user/other-app",
      },
      [],
      [],
    );

    const facets = getSessionFacets(db);
    const hub = facets.by_project.find((p) => p.key === "session-hub");
    expect(hub?.count).toBe(2);
    expect(facets.by_project.some((p) => p.key === "other-app")).toBe(true);

    const page = listSessions(db, { limit: 1, offset: 0 });
    expect(page.sessions).toHaveLength(1);
    expect(page.facets.by_project.find((p) => p.key === "session-hub")?.count).toBe(2);

    db.close();
  });
});

describe("searchSessions quick miss", () => {
  it("does not fall back to deep when quick has no hits", () => {
    const db = new SessionHubDatabase({ memory: true });
    const out = searchSessions(db, { query: "zzznomatchzz", mode: "quick", limit: 5 });
    expect(out.sessions).toHaveLength(0);
    expect(out.mode).toBe("quick");
    expect(out.hint).toMatch(/Deep/);
    db.close();
  });
});