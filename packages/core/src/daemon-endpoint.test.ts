import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  clearDaemonEndpointIfPid,
  daemonEndpointPath,
  daemonSpawnLockPath,
  readDaemonEndpoint,
  reclaimStaleDaemonSpawnLock,
  releaseDaemonSpawnLock,
  tryAcquireDaemonSpawnLock,
  writeDaemonEndpoint,
} from "./daemon-endpoint.js";

describe("daemon endpoint registry", () => {
  it("round-trips endpoint json", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shub-ep-"));
    const prev = process.env.SESSION_HUB_DATA_DIR;
    process.env.SESSION_HUB_DATA_DIR = dir;
    try {
      writeDaemonEndpoint({
        host: "127.0.0.1",
        port: 42_001,
        token: "abc123456789",
        pid: process.pid,
      });
      expect(fs.existsSync(daemonEndpointPath())).toBe(true);
      const ep = readDaemonEndpoint();
      expect(ep?.port).toBe(42_001);
      expect(ep?.token).toBe("abc123456789");
      clearDaemonEndpointIfPid(process.pid);
      expect(readDaemonEndpoint()).toBeUndefined();
    } finally {
      if (prev === undefined) {
        delete process.env.SESSION_HUB_DATA_DIR;
      } else {
        process.env.SESSION_HUB_DATA_DIR = prev;
      }
    }
  });

  it("reclaims stale spawn lock when holder pid exited", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shub-lock-"));
    const prev = process.env.SESSION_HUB_DATA_DIR;
    process.env.SESSION_HUB_DATA_DIR = dir;
    try {
      fs.writeFileSync(daemonSpawnLockPath(), "999999999");
      expect(reclaimStaleDaemonSpawnLock()).toBe(true);
      const fd = tryAcquireDaemonSpawnLock();
      expect(fd).toBeDefined();
      releaseDaemonSpawnLock(fd);
      expect(fs.existsSync(daemonSpawnLockPath())).toBe(false);
    } finally {
      releaseDaemonSpawnLock(undefined);
      if (prev === undefined) {
        delete process.env.SESSION_HUB_DATA_DIR;
      } else {
        process.env.SESSION_HUB_DATA_DIR = prev;
      }
    }
  });
});