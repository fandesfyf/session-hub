import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

import { DaemonClient } from "./daemon-client.js";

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
      stderr.emit("data", Buffer.from("Error: boom"));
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

  it("passes --parent-pid and uses piped stdio when spawning", async () => {
    const spawn = vi.fn(() =>
      fakeChild(
        '{"host":"127.0.0.1","port":9,"token":"12345678","pid":1}',
      ) as never,
    );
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
    expect(args).toContain("--parent-pid");
    expect(args[args.indexOf("--parent-pid") + 1]).toBe(String(process.pid));
    expect(spawn.mock.calls[0]![2]).toMatchObject({
      stdio: ["pipe", "pipe", "pipe"],
    });
    await client.stop();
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
});