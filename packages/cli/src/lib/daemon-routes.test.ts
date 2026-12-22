import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";
import { SessionHubDatabase, type SessionId } from "@session-hub/core";

import { executeConvert } from "./daemon-convert.js";
import { startDaemon } from "./daemon-server.js";
import { installMcp } from "./install.js";

const repoRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);

describe("daemon convert/apply routes", () => {
  let db: SessionHubDatabase;
  let dbPath: string;
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;

  afterEach(async () => {
    await daemon?.close();
    daemon = undefined;
    db.close();
    if (dbPath && fs.existsSync(dbPath)) {
      fs.rmSync(path.dirname(dbPath), { recursive: true, force: true });
    }
  });

  it("POST /convert writes output jsonl", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shub-daemon-conv-"));
    dbPath = path.join(root, "index.db");
    const sample = path.join(repoRoot, "fixtures/claude/sample.jsonl");
    const sessionId = "claude:sample-fixture" as SessionId;
    db = new SessionHubDatabase({ dbPath });
    const stat = fs.statSync(sample);
    db.upsertSessionBundle(
      {
        sessionId,
        provider: "claude",
        rawId: "sample-fixture",
        title: "sample",
        lastModified: "2026-01-01T00:00:00.000Z",
        filePath: sample,
        fileSize: stat.size,
        fileMtimeMs: stat.mtimeMs,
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
      },
      [],
      [],
    );

    const outPath = path.join(root, "out.jsonl");
    const direct = executeConvert(db, {
      session_id: sessionId,
      to: "codex",
      out_path: outPath,
    });
    expect(direct.lines.length).toBeGreaterThan(0);
    expect(fs.existsSync(outPath)).toBe(true);

    daemon = await startDaemon({ db, token: "t-convert" });
    const res = await fetch(`http://127.0.0.1:${daemon.port}/convert`, {
      method: "POST",
      headers: {
        authorization: "Bearer t-convert",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        session_id: sessionId,
        to: "codex",
        out_path: path.join(root, "out2.jsonl"),
      }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; data: { output_path: string } };
    expect(json.ok).toBe(true);
    expect(fs.existsSync(json.data.output_path)).toBe(true);
  });

  it("POST /apply returns 409 on external edit conflict", async () => {
    db = new SessionHubDatabase({ memory: true });
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shub-http-apply-"));
    const file = path.join(root, "f.txt");
    fs.writeFileSync(file, "v1", "utf8");
    const sessionId = "cursor:http-apply" as SessionId;
    db.upsertSessionBundle(
      {
        sessionId,
        provider: "cursor",
        rawId: "http-apply",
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

    daemon = await startDaemon({ db, token: "t-apply" });
    const base = `http://127.0.0.1:${daemon.port}`;
    const headers = {
      authorization: "Bearer t-apply",
      "content-type": "application/json",
    };

    const apply = await fetch(`${base}/apply`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        session_id: sessionId,
        turn_index: 0,
        file_path: file,
        action: "apply",
        new_content: "v2",
      }),
    });
    expect(apply.status).toBe(200);

    fs.writeFileSync(file, "outside", "utf8");
    const undo = await fetch(`${base}/apply`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        session_id: sessionId,
        turn_index: 0,
        file_path: file,
        action: "undo",
      }),
    });
    expect(undo.status).toBe(409);
    const body = (await undo.json()) as {
      conflict: boolean;
      conflict_reason: string;
    };
    expect(body.conflict).toBe(true);
    expect(body.conflict_reason).toBeTruthy();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("GET /apply/history lists records", async () => {
    db = new SessionHubDatabase({ memory: true });
    daemon = await startDaemon({ db, token: "t-hist" });
    const base = `http://127.0.0.1:${daemon.port}`;
    const res = await fetch(
      `${base}/apply/history?session_id=cursor:none&limit=5`,
      { headers: { authorization: "Bearer t-hist" } },
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; data: { records: unknown[] } };
    expect(json.ok).toBe(true);
    expect(Array.isArray(json.data.records)).toBe(true);
  });
});

describe("install-mcp codex", () => {
  it("dry-run previews config.toml merge", () => {
    const results = installMcp("codex", true);
    expect(results[0]?.config_path).toMatch(/config\.toml$/);
    expect(results[0]?.preview_toml).toContain("[mcp_servers.session-hub]");
    expect(results[0]?.preview_toml).toContain('command = "node"');
  });
});