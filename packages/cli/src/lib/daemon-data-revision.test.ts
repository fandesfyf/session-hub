import { afterEach, describe, expect, it } from "vitest";
import { SessionHubDatabase, type SessionId } from "@session-hub/core";

import { startDaemon } from "./daemon-server.js";

describe("daemon data_revision", () => {
  let db: SessionHubDatabase;
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;

  afterEach(async () => {
    await daemon?.close();
    daemon = undefined;
    db.close();
  });

  it("bumps on /meta and exposes via /index/status", async () => {
    db = new SessionHubDatabase({ memory: true });
    const id = "cursor:rev-test" as SessionId;
    db.upsertSessionBundle(
      {
        sessionId: id,
        provider: "cursor",
        rawId: "rev-test",
        title: "t",
        lastModified: "2026-01-01T00:00:00.000Z",
        filePath: "/x.jsonl",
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

    daemon = await startDaemon({ db, token: "t-rev" });
    const headers = {
      authorization: "Bearer t-rev",
      "content-type": "application/json",
    };

    const before = await fetch(`http://127.0.0.1:${daemon.port}/index/status`, {
      headers,
    });
    const beforeJson = (await before.json()) as {
      ok: boolean;
      data: { data_revision?: number };
    };
    expect(beforeJson.data.data_revision).toBe(0);

    const meta = await fetch(`http://127.0.0.1:${daemon.port}/meta`, {
      method: "POST",
      headers,
      body: JSON.stringify({ session_id: id, action: "pin" }),
    });
    expect(meta.status).toBe(200);

    const after = await fetch(`http://127.0.0.1:${daemon.port}/health`, {
      headers,
    });
    const afterJson = (await after.json()) as {
      ok: boolean;
      data: { data_revision?: number };
    };
    expect(afterJson.data.data_revision).toBe(1);
  });
});