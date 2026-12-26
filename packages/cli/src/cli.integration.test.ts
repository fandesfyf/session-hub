import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SessionHubDatabase, runIncrementalScan } from "@session-hub/core";

import { runCli } from "./cli.js";
import { closeSharedDb } from "./lib/db.js";
import { startDaemon } from "./lib/daemon-server.js";
import { installMcp } from "./lib/install.js";

const repoRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

describe(
  "shub CLI integration",
  () => {
  let dbPath: string;
  let prevDbEnv: string | undefined;

  beforeEach(() => {
    prevDbEnv = process.env.SESSION_HUB_DB_PATH;
    process.env.SESSION_HUB_SKIP_REFRESH = "1";
    dbPath = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), "shub-cli-")),
      "index.db",
    );
    process.env.SESSION_HUB_DB_PATH = dbPath;
  });

  afterEach(() => {
    closeSharedDb();
    if (prevDbEnv === undefined) {
      delete process.env.SESSION_HUB_DB_PATH;
    } else {
      process.env.SESSION_HUB_DB_PATH = prevDbEnv;
    }
    delete process.env.SESSION_HUB_SKIP_REFRESH;
  });

  const fixtureRoots = {
    cursor: [path.join(repoRoot, "fixtures/cursor")],
    codex: [path.join(repoRoot, "fixtures/codex")],
    claude: [path.join(repoRoot, "fixtures/claude")],
    antigravity: [path.join(repoRoot, "fixtures/antigravity")],
  };

  it("reindex and list/search/show against fixtures", async () => {
    const bootstrap = new SessionHubDatabase({ dbPath });
    await runIncrementalScan(bootstrap, { full: true, roots: fixtureRoots });
    bootstrap.close();

    expect(await runCli(["list", "--json", "--limit", "5"])).toBe(0);
    expect(await runCli(["search", "session", "--json", "--limit", "3"])).toBe(
      0,
    );

    const db = new SessionHubDatabase({ dbPath });
    const id = db
      .listRecentSessions({ limit: 1 })[0]?.sessionId;
    db.close();
    expect(id).toBeDefined();
    expect(await runCli(["show", id!, "--json", "--limit", "2"])).toBe(0);
  });

  it("meta pin/export/import roundtrip", async () => {
    await runIncrementalScan(new SessionHubDatabase({ dbPath }), {
      full: true,
      roots: { codex: [path.join(repoRoot, "fixtures/codex")] },
    });

    const db = new SessionHubDatabase({ dbPath });
    const id = db.listRecentSessions({ limit: 1 })[0]?.sessionId;
    expect(id).toBeDefined();
    expect(await runCli(["meta", id!, "--pin", "--json"])).toBe(0);

    const out = path.join(path.dirname(dbPath), "out.md");
    expect(await runCli(["export", id!, "--out", out, "--json"])).toBe(0);
    expect(fs.existsSync(out)).toBe(true);

    const raw = fs.readFileSync(out, "utf8");
    const reimport = path.join(path.dirname(dbPath), "reimport.md");
    fs.writeFileSync(reimport, raw);
    expect(await runCli(["import", reimport, "--json"])).toBe(0);
    db.close();
  });

  it("usage and doctor", async () => {
    await runIncrementalScan(new SessionHubDatabase({ dbPath }), {
      full: true,
      roots: { cursor: [path.join(repoRoot, "fixtures/cursor")] },
    });
    expect(await runCli(["usage", "--json"])).toBe(0);
    expect(await runCli(["doctor", "--json"])).toBe(0);
  });

  it("install-mcp dry-run merges without writing", async () => {
    const results = installMcp("cursor", true);
    expect(results[0]?.preview?.mcpServers).toBeDefined();
    expect(
      (results[0]?.preview?.mcpServers as Record<string, unknown>)["session-hub"],
    ).toBeDefined();
    expect(
      await runCli(["install-mcp", "--target", "cursor", "--dry-run", "--json"]),
    ).toBe(0);
  });

  it("daemon health, auth, search, graceful close", async () => {
    await runIncrementalScan(new SessionHubDatabase({ dbPath }), {
      full: true,
      roots: { codex: [path.join(repoRoot, "fixtures/codex")] },
    });
    const db = new SessionHubDatabase({ dbPath });
    const daemon = await startDaemon({
      db,
      token: "test-token",
      version: "test",
    });

    const base = `http://127.0.0.1:${daemon.port}`;
    const noAuth = await fetch(`${base}/health`);
    expect(noAuth.status).toBe(401);

    const health = await fetch(`${base}/health`, {
      headers: { authorization: "Bearer test-token" },
    });
    expect(health.status).toBe(200);
    const healthJson = (await health.json()) as { ok: boolean };
    expect(healthJson.ok).toBe(true);

    const search = await fetch(`${base}/sessions/search`, {
      method: "POST",
      headers: {
        authorization: "Bearer test-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ query: "test", limit: 2 }),
    });
    expect(search.status).toBe(200);

    await daemon.close();
    db.close();
  });

  it("fork rejects invalid --turn", async () => {
    await runIncrementalScan(new SessionHubDatabase({ dbPath }), {
      full: true,
      roots: { codex: [path.join(repoRoot, "fixtures/codex")] },
    });
    const db = new SessionHubDatabase({ dbPath });
    const id = db.listRecentSessions({ limit: 1 })[0]?.sessionId;
    db.close();
    expect(id).toBeDefined();
    expect(await runCli(["fork", id!, "--turn", "0", "--json"])).toBe(1);
    expect(await runCli(["fork", id!, "--turn", "abc"])).toBe(1);
  });

  it("convert rejects unsupported provider", async () => {
    await runIncrementalScan(new SessionHubDatabase({ dbPath }), {
      full: true,
      roots: { cursor: [path.join(repoRoot, "fixtures/cursor")] },
    });
    const db = new SessionHubDatabase({ dbPath });
    const id = db.listRecentSessions({ tool: "cursor", limit: 1 })[0]?.sessionId;
    db.close();
    expect(id).toBeDefined();
    expect(await runCli(["convert", id!, "--to", "codex", "--json"])).toBe(1);
  });

  it("install-mcp rejects invalid --target", async () => {
    expect(await runCli(["install-mcp", "--target", "nope", "--json"])).toBe(1);
  });

  it("install-mcp --help exits 0 without writing MCP config", async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "shub-help-home-"));
    const cursorMcp = path.join(home, ".cursor", "mcp.json");
    const prevHome = process.env.HOME;
    process.env.HOME = home;
    try {
      expect(await runCli(["install-mcp", "--help"])).toBe(0);
      expect(fs.existsSync(cursorMcp)).toBe(false);
    } finally {
      if (prevHome === undefined) delete process.env.HOME;
      else process.env.HOME = prevHome;
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it("emits JSON error on failure when --json is set", async () => {
    const { spawnSync } = await import("node:child_process");
    const cliEntry = path.join(repoRoot, "packages/cli/dist/index.js");
    const res = spawnSync(
      process.execPath,
      [cliEntry, "no-such-cmd", "--json"],
      { encoding: "utf8", env: { ...process.env, SESSION_HUB_SKIP_REFRESH: "1" } },
    );
    expect(res.status).toBe(1);
    const parsed = JSON.parse(res.stdout.trim()) as { ok: boolean; error: string };
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toMatch(/unknown command/);
  });

  it("archive export path when session file exists", async () => {
    const db = new SessionHubDatabase({ dbPath });
    const fixture = path.join(repoRoot, "fixtures/codex");
    await runIncrementalScan(db, { full: true, roots: { codex: [fixture] } });
    const id = db.listRecentSessions({ limit: 1 })[0]?.sessionId;
    expect(id).toBeDefined();
    const session = db.getSessionById(id!);
    if (session && fs.existsSync(session.filePath)) {
      expect(await runCli(["archive", id!, "--json"])).toBe(0);
    }
    db.close();
  });
  },
  60_000,
);