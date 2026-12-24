import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  clearDaemonEndpointIfPid,
  writeDaemonEndpoint,
} from "@session-hub/core";

import { startDaemon } from "./lib/daemon-server.js";
import { openDb } from "./lib/db.js";
import { runCli } from "./cli.js";

describe("shub serve registry reuse", () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const d of dirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
    dirs.length = 0;
  });

  it("exits after reporting an existing healthy daemon", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "shub-serve-adopt-"));
    dirs.push(dataDir);
    const prev = process.env.SESSION_HUB_DATA_DIR;
    process.env.SESSION_HUB_DATA_DIR = dataDir;

    const db = openDb();
    const daemon = await startDaemon({ db, port: 0, watch: false });
    writeDaemonEndpoint({
      host: "127.0.0.1",
      port: daemon.port,
      token: daemon.token,
      pid: process.pid,
    });

  try {
      const code = await runCli(["serve", "--json"]);
      expect(code).toBe(0);
    } finally {
      clearDaemonEndpointIfPid(process.pid);
      await daemon.close();
      db.close();
      if (prev === undefined) {
        delete process.env.SESSION_HUB_DATA_DIR;
      } else {
        process.env.SESSION_HUB_DATA_DIR = prev;
      }
    }
  });
});