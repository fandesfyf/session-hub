import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const cliEntry = path.join(repoRoot, "packages/cli/dist/index.js");

function readReadyLine(stream: NodeJS.ReadableStream): Promise<string> {
  return new Promise((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      const line =
        chunk
          .toString("utf8")
          .split("\n")
          .map((s) => s.trim())
          .find(Boolean) ?? "";
      if (line) {
        stream.off("data", onData);
        resolve(line);
      }
    };
    stream.on("data", onData);
    stream.on("error", reject);
  });
}

function waitExit(proc: ChildProcess, ms: number): Promise<number | null> {
  return new Promise((resolve, reject) => {
    if (proc.exitCode !== null) {
      resolve(proc.exitCode);
      return;
    }
    const t = setTimeout(() => reject(new Error("timed out waiting for exit")), ms);
    proc.once("exit", (code) => {
      clearTimeout(t);
      resolve(code);
    });
  });
}

describe("cmdServe piped stdin", () => {
  it("standalone serve stays up after piped stdin closes", async () => {
    expect(fs.existsSync(cliEntry)).toBe(true);
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "shub-serve-stdin-"));
    const child = spawn(process.execPath, [cliEntry, "serve"], {
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        SESSION_HUB_DATA_DIR: dataDir,
        SESSION_HUB_SKIP_REFRESH: "1",
      },
    });

    try {
      const line = await readReadyLine(child.stdout!);
      const info = JSON.parse(line) as { port: number; pid: number };
      expect(info.port).toBeGreaterThan(0);
      expect(info.pid).toBeGreaterThan(0);

      await new Promise((r) => setTimeout(r, 400));
      expect(child.exitCode).toBeNull();

      child.stdin!.end();
      await new Promise((r) => setTimeout(r, 400));
      expect(child.exitCode).toBeNull();

      child.kill("SIGTERM");
      const code = await waitExit(child, 8_000);
      expect(code === 0 || (process.platform === "win32" && code === null)).toBe(
        true,
      );
    } finally {
      if (child.exitCode === null) {
        child.kill("SIGKILL");
      }
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  }, 20_000);
});