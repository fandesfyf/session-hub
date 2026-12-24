import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";
import { SessionHubDatabase, type SessionId } from "@session-hub/core";

import { startDaemon } from "./daemon-server.js";

describe("daemon HTTP status codes", () => {
  let db: SessionHubDatabase;
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;
  let dbPath: string;

  afterEach(async () => {
    await daemon?.close();
    daemon = undefined;
    db.close();
    if (dbPath && fs.existsSync(dbPath)) {
      fs.rmSync(path.dirname(dbPath), { recursive: true, force: true });
    }
  });

  it("returns 400 for invalid list limit", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shub-http-400-"));
    dbPath = path.join(root, "index.db");
    db = new SessionHubDatabase({ dbPath });
    daemon = await startDaemon({ db, token: "tok" });
    const res = await fetch(
      `http://127.0.0.1:${daemon.port}/sessions/recent?limit=abc`,
      { headers: { authorization: "Bearer tok" } },
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 for whitespace-only search query", async () => {
    db = new SessionHubDatabase({ memory: true });
    daemon = await startDaemon({ db, token: "tok2b" });
    const res = await fetch(`http://127.0.0.1:${daemon.port}/sessions/search`, {
      method: "POST",
      headers: {
        authorization: "Bearer tok2b",
        "content-type": "application/json",
      },
      body: JSON.stringify({ query: "   " }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 for empty search query", async () => {
    db = new SessionHubDatabase({ memory: true });
    daemon = await startDaemon({ db, token: "tok2" });
    const res = await fetch(`http://127.0.0.1:${daemon.port}/sessions/search`, {
      method: "POST",
      headers: {
        authorization: "Bearer tok2",
        "content-type": "application/json",
      },
      body: JSON.stringify({ query: "" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 for malformed JSON", async () => {
    db = new SessionHubDatabase({ memory: true });
    daemon = await startDaemon({ db, token: "tok3" });
    const res = await fetch(`http://127.0.0.1:${daemon.port}/sessions/search`, {
      method: "POST",
      headers: {
        authorization: "Bearer tok3",
        "content-type": "application/json",
      },
      body: "{not-json",
    });
    expect(res.status).toBe(400);
  });

  it("returns 404 for missing session", async () => {
    db = new SessionHubDatabase({ memory: true });
    daemon = await startDaemon({ db, token: "tok4" });
    const missing = "cursor:missing" as SessionId;
    const res = await fetch(
      `http://127.0.0.1:${daemon.port}/sessions/${encodeURIComponent(missing)}`,
      { headers: { authorization: "Bearer tok4" } },
    );
    expect(res.status).toBe(404);
  });
});