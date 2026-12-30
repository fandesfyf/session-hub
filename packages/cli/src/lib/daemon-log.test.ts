import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  daemonLogFilePath,
  installDaemonStdioGuards,
  logDaemonRequest,
} from "./daemon-log.js";

let prevDataDir: string | undefined;
let prevDebug: string | undefined;

beforeEach(() => {
  prevDataDir = process.env.SESSION_HUB_DATA_DIR;
  prevDebug = process.env.SESSION_HUB_DEBUG;
  process.env.SESSION_HUB_DATA_DIR = fs.mkdtempSync(
    path.join(os.tmpdir(), "sh-dlog-"),
  );
});

afterEach(() => {
  if (prevDataDir === undefined) {
    delete process.env.SESSION_HUB_DATA_DIR;
  } else {
    process.env.SESSION_HUB_DATA_DIR = prevDataDir;
  }
  if (prevDebug === undefined) {
    delete process.env.SESSION_HUB_DEBUG;
  } else {
    process.env.SESSION_HUB_DEBUG = prevDebug;
  }
});

describe("daemon logging", () => {
  it("writes ISO-timestamped lines to daemon.log when SESSION_HUB_DEBUG=1", () => {
    process.env.SESSION_HUB_DEBUG = "1";
    logDaemonRequest("GET", "/health", 12);
    const text = fs.readFileSync(daemonLogFilePath(), "utf8");
    expect(text).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(text).toContain("[daemon] GET /health 12ms");
  });

  it("child serve survives closed stderr pipe (EPIPE regression)", async () => {
    const cliRoot = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../..",
    );
    const entry = path.join(cliRoot, "dist/index.js");
    const dataDir = process.env.SESSION_HUB_DATA_DIR!;
    const proc = spawn(
      process.execPath,
      [entry, "serve", "--watch", "--ignore-registry"],
      {
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
        env: {
          ...process.env,
          SESSION_HUB_DATA_DIR: dataDir,
          SESSION_HUB_DEBUG: "1",
          SESSION_HUB_SKIP_REFRESH: "1",
        },
      },
    );

    const exitPromise = new Promise<number | null>((resolve) => {
      proc.on("exit", (code) => resolve(code));
    });

    const readyLine = await new Promise<string>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("ready timeout")), 30_000);
      proc.stdout?.on("data", (chunk) => {
        const line = chunk.toString("utf8").split("\n")[0] ?? "";
        if (line.trim()) {
          clearTimeout(t);
          resolve(line);
        }
      });
      proc.on("error", reject);
    });

    const info = JSON.parse(readyLine) as { port: number; token: string };
    proc.stderr?.destroy();
    proc.stdout?.destroy();
    proc.unref?.();

    const res = await fetch(`http://127.0.0.1:${info.port}/health`, {
      headers: { Authorization: `Bearer ${info.token}` },
    });
    expect(res.ok).toBe(true);

    await new Promise((r) => setTimeout(r, 400));
    const raced = await Promise.race([
      exitPromise,
      new Promise<"alive">((r) => setTimeout(() => r("alive"), 800)),
    ]);
    expect(raced).toBe("alive");
    try {
      process.kill(proc.pid!, "SIGTERM");
    } catch {
      /* already exited */
    }
  });

  it("installDaemonStdioGuards ignores EPIPE on stderr", () => {
    installDaemonStdioGuards();
    process.stderr.destroy();
    expect(() => {
      process.stderr.write("test\n");
    }).not.toThrow();
  });
});