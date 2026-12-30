import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  daemonEndpointPath,
  daemonSpawnLockPath,
  writeDaemonEndpoint,
} from "@session-hub/core";

import { stopDaemon } from "./daemon-stop.js";

let prevDataDir: string | undefined;

beforeEach(() => {
  prevDataDir = process.env.SESSION_HUB_DATA_DIR;
  process.env.SESSION_HUB_DATA_DIR = fs.mkdtempSync(
    path.join(os.tmpdir(), "sh-stop-"),
  );
});

afterEach(() => {
  if (prevDataDir === undefined) {
    delete process.env.SESSION_HUB_DATA_DIR;
  } else {
    process.env.SESSION_HUB_DATA_DIR = prevDataDir;
  }
});

describe("stopDaemon", () => {
  it("returns stopped:false when no endpoint exists", async () => {
    const r = await stopDaemon();
    expect(r.stopped).toBe(false);
    expect(fs.existsSync(daemonEndpointPath())).toBe(false);
  });

  it("clears stale endpoint when pid is not running", async () => {
    writeDaemonEndpoint({
      host: "127.0.0.1",
      port: 1,
      token: "1234567890abcdef",
      pid: 999_999_999,
    });
    fs.writeFileSync(daemonSpawnLockPath(), "999999999\n");
    const r = await stopDaemon();
    expect(r.stopped).toBe(false);
    expect(r.was_alive).toBe(false);
    expect(fs.existsSync(daemonEndpointPath())).toBe(false);
    expect(fs.existsSync(daemonSpawnLockPath())).toBe(false);
  });
});