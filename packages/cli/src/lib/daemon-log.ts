import fs from "node:fs";
import path from "node:path";

import { resolveDataDir } from "@session-hub/core";

const MAX_LOG_BYTES = 5 * 1024 * 1024;

let loggingInstalled = false;

export function daemonLogFilePath(): string {
  return path.join(resolveDataDir(), "daemon.log");
}

function rotateDaemonLogIfNeeded(filePath: string): void {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size <= MAX_LOG_BYTES) {
      return;
    }
    const rotated = `${filePath}.1`;
    try {
      fs.unlinkSync(rotated);
    } catch {
      /* ignore */
    }
    fs.renameSync(filePath, rotated);
  } catch {
    /* no log yet */
  }
}

/** Append one line to the persistent daemon log (ISO timestamp prefix). */
export function writeDaemonLog(line: string): void {
  const filePath = daemonLogFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  rotateDaemonLogIfNeeded(filePath);
  const ts = new Date().toISOString();
  fs.appendFileSync(filePath, `${ts} ${line}\n`);
}

/** Ignore EPIPE when a spawner closed our stderr pipe; other errors go to daemon.log. */
export function installDaemonStdioGuards(): void {
  process.stderr.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EPIPE") {
      return;
    }
    writeDaemonLog(`stderr stream error: ${err.message}`);
  });
  process.stdout.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EPIPE") {
      return;
    }
    writeDaemonLog(`stdout stream error: ${err.message}`);
  });
}

/**
 * File-backed logging + global error hooks for `shub serve` children.
 * Safe to call once per process.
 */
export function setupDaemonProcessLogging(): void {
  if (loggingInstalled) {
    return;
  }
  loggingInstalled = true;
  installDaemonStdioGuards();
  writeDaemonLog(`daemon logging enabled pid=${process.pid}`);

  process.on("uncaughtException", (err) => {
    writeDaemonLog(
      `uncaughtException: ${err instanceof Error ? err.stack ?? err.message : String(err)}`,
    );
    process.exit(1);
  });
  process.on("unhandledRejection", (reason) => {
    writeDaemonLog(
      `unhandledRejection: ${
        reason instanceof Error
          ? (reason.stack ?? reason.message)
          : String(reason)
      }`,
    );
    process.exit(1);
  });
}

/** Request timing / debug lines (never crash on closed stderr pipe). */
export function logDaemonRequest(
  method: string,
  pathname: string,
  ms: number,
): void {
  const line = `[daemon] ${method} ${pathname} ${ms}ms`;
  if (process.env.SESSION_HUB_DEBUG === "1" || ms > 500) {
    writeDaemonLog(line);
    try {
      process.stderr.write(`${line}\n`);
    } catch {
      /* ignore */
    }
  }
}