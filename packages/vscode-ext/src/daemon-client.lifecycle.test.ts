import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { writeDaemonEndpoint } from "@session-hub/core";

import { DaemonClient } from "./daemon-client.js";

let prevDataDir: string | undefined;
let tmpDataDir: string | undefined;

beforeEach(() => {
  prevDataDir = process.env.SESSION_HUB_DATA_DIR;
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sh-daemon-test-"));
  process.env.SESSION_HUB_DATA_DIR = tmpDataDir;
});

afterEach(() => {
  if (prevDataDir === undefined) {
    delete process.env.SESSION_HUB_DATA_DIR;
  } else {
    process.env.SESSION_HUB_DATA_DIR = prevDataDir;
  }
  if (tmpDataDir) {
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
    tmpDataDir = undefined;
  }
});

function fakeChild(stdoutLine: string, failStart = false) {
  const stdout = new EventEmitter();
  const stderr = new EventEmitter();
  const proc = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
    pid: number;
    killed: boolean;
    kill: (signal?: string) => void;
    exitCode: number | null;
    signalCode: NodeJS.Signals | null;
  };
  proc.stdout = stdout;
  proc.stderr = stderr;
  proc.pid = 4242;
  proc.killed = false;
  proc.exitCode = null;
  proc.signalCode = null;
  proc.kill = () => {
    if (proc.killed) {
      return;
    }
    proc.killed = true;
    proc.exitCode = 0;
    setImmediate(() => proc.emit("exit", 0, null));
  };

  setImmediate(() => {
    if (failStart) {
      proc.exitCode = 1;
      setImmediate(() => proc.emit("exit", 1, null));
      return;
    }
    stdout.emit("data", Buffer.from(`${stdoutLine}\n`));
  });

  return proc;
}

describe("DaemonClient lifecycle", () => {
  it("recovers after failed start on retry", async () => {
    let attempt = 0;
    const fetchImpl = vi.fn(async () =>
      Response.json({
        ok: true,
        data: { status: "ok", version: "0", pid: 1, uptime_seconds: 0 },
      }),
    );
    const client = new DaemonClient({
      resolveShub: () => "/bin/shub",
      spawnProcess: vi.fn(() => {
        attempt += 1;
        return fakeChild(
          '{"host":"127.0.0.1","port":9,"token":"12345678","pid":1}',
          attempt === 1,
        ) as never;
      }),
      fetchImpl,
    });

    await expect(client.ensureStarted()).rejects.toThrow();
    await client.ensureStarted();
    expect(client.isConnected()).toBe(true);
    await client.stop();
  });

  it("spawns standalone detached daemon without --parent-pid", async () => {
    const proc = fakeChild(
      '{"host":"127.0.0.1","port":9,"token":"12345678","pid":1}',
    );
    const spawn = vi.fn(() => proc as never);
    const fetchImpl = vi.fn(async () =>
      Response.json({
        ok: true,
        data: { status: "ok", version: "0", pid: 1, uptime_seconds: 0 },
      }),
    );
    const client = new DaemonClient({
      resolveShub: () => "/pkg/cli/dist/index.js",
      spawnProcess: spawn,
      fetchImpl,
    });
    await client.ensureStarted();
    expect(spawn).toHaveBeenCalledTimes(1);
    const args = spawn.mock.calls[0]![1] as string[];
    expect(args).not.toContain("--parent-pid");
    expect(spawn.mock.calls[0]![2]).toMatchObject({
      detached: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    await client.stop();
    // Window stop() only detaches; it must not kill the standalone daemon.
    expect(proc.killed).toBe(false);
  });

  it("single-flight ensureStarted spawns only one child", async () => {
    let spawns = 0;
    const fetchImpl = vi.fn(async () =>
      Response.json({
        ok: true,
        data: { status: "ok", version: "0", pid: 1, uptime_seconds: 0 },
      }),
    );
    const client = new DaemonClient({
      resolveShub: () => "/bin/shub",
      spawnProcess: vi.fn(() => {
        spawns += 1;
        return fakeChild(
          '{"host":"127.0.0.1","port":9,"token":"12345678","pid":1}',
        ) as never;
      }),
      fetchImpl,
    });
    await Promise.all([client.ensureStarted(), client.ensureStarted()]);
    expect(spawns).toBe(1);
    await client.stop();
  });

  it("stop returns immediately when child already exited", async () => {
    const proc = fakeChild(
      '{"host":"127.0.0.1","port":9,"token":"12345678","pid":1}',
    );
    const fetchImpl = vi.fn(async () =>
      Response.json({
        ok: true,
        data: { status: "ok", version: "0", pid: 1, uptime_seconds: 0 },
      }),
    );
    const client = new DaemonClient({
      resolveShub: () => "/bin/shub",
      spawnProcess: vi.fn(() => proc as never),
      fetchImpl,
    });

    await client.ensureStarted();
    (proc as { exitCode: number | null }).exitCode = 0;
    const t0 = Date.now();
    await client.stop();
    expect(Date.now() - t0).toBeLessThan(200);
  });

  it("reconnects on ECONNREFUSED after endpoint file points to new port", async () => {
    const deadPorts = new Set<string>();
    const fetchImpl = vi.fn(async (url: string) => {
      const u = new URL(url);
      if (deadPorts.has(u.port)) {
        const err = new Error("fetch failed");
        (err as NodeJS.ErrnoException).code = "ECONNREFUSED";
        throw err;
      }
      if (u.pathname.endsWith("/health")) {
        return Response.json({
          ok: true,
          data: {
            status: "ok",
            version: "0",
            pid: process.pid,
            uptime_seconds: 1,
          },
        });
      }
      if (u.pathname.endsWith("/index/status")) {
        return Response.json({
          ok: true,
          data: {
            db_path: "/tmp/x.db",
            schema_version: "1",
            parser_version: "v1",
            session_count: 0,
            message_count: 0,
            skipped_file_count: 0,
            index_freshness: {
              possibly_stale: false,
              disk_latest_mtime_ms: 0,
              indexed_latest_turn_time_ms: null,
            },
            watcher_enabled: false,
          },
        });
      }
      throw new Error(`unexpected ${url}`);
    });

    writeDaemonEndpoint({
      host: "127.0.0.1",
      port: 38_440,
      token: "12345678",
      pid: 1,
    });

    const client = new DaemonClient({
      resolveShub: () => "/bin/shub",
      spawnProcess: vi.fn(
        () =>
          fakeChild(
            `{"host":"127.0.0.1","port":38442,"token":"87654321","pid":${process.pid}}`,
          ) as never,
      ),
      fetchImpl,
    });

    await client.ensureStarted();
    deadPorts.add("38442");
    writeDaemonEndpoint({
      host: "127.0.0.1",
      port: 38_443,
      token: "87654321",
      pid: process.pid,
    });

    const status = await client.indexStatus();
    expect(status.session_count).toBe(0);
    expect(
      fetchImpl.mock.calls.some((c) => new URL(String(c[0])).port === "38443"),
    ).toBe(true);
    await client.stop();
  });
});