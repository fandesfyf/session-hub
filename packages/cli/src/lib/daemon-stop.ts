import fs from "node:fs";

import {
  daemonEndpointPath,
  daemonSpawnLockPath,
  isProcessAlive,
  readDaemonEndpoint,
  reclaimStaleDaemonSpawnLock,
} from "@session-hub/core";

export interface StopDaemonResult {
  stopped: boolean;
  pid?: number | undefined;
  was_alive?: boolean | undefined;
  message: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function removeDaemonMarkerFiles(): void {
  for (const file of [daemonEndpointPath(), daemonSpawnLockPath()]) {
    try {
      fs.unlinkSync(file);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Stop the recorded Session Hub daemon (SIGTERM, optional SIGKILL) and clear endpoint/lock files.
 * Does not delete index.db or other user data.
 */
export async function stopDaemon(options?: {
  termWaitMs?: number | undefined;
  sigkillAfterMs?: number | undefined;
}): Promise<StopDaemonResult> {
  reclaimStaleDaemonSpawnLock();
  const ep = readDaemonEndpoint();
  if (!ep) {
    removeDaemonMarkerFiles();
    return { stopped: false, message: "No daemon endpoint file; nothing to stop." };
  }

  const wasAlive = isProcessAlive(ep.pid);
  if (!wasAlive) {
    removeDaemonMarkerFiles();
    return {
      stopped: false,
      pid: ep.pid,
      was_alive: false,
      message: `Daemon pid ${ep.pid} is not running; cleared stale endpoint.`,
    };
  }

  const termWaitMs = options?.termWaitMs ?? 2_000;
  const sigkillAfterMs = options?.sigkillAfterMs ?? 2_000;

  try {
    process.kill(ep.pid, "SIGTERM");
  } catch (e) {
    removeDaemonMarkerFiles();
    const msg = e instanceof Error ? e.message : String(e);
    return {
      stopped: false,
      pid: ep.pid,
      was_alive: false,
      message: `Failed to signal pid ${ep.pid}: ${msg}`,
    };
  }

  const deadline = Date.now() + termWaitMs;
  while (Date.now() < deadline && isProcessAlive(ep.pid)) {
    await sleep(50);
  }

  if (isProcessAlive(ep.pid)) {
    try {
      process.kill(ep.pid, "SIGKILL");
    } catch {
      /* ignore */
    }
    const killDeadline = Date.now() + sigkillAfterMs;
    while (Date.now() < killDeadline && isProcessAlive(ep.pid)) {
      await sleep(50);
    }
  }

  removeDaemonMarkerFiles();
  const stillAlive = isProcessAlive(ep.pid);
  if (stillAlive) {
    return {
      stopped: false,
      pid: ep.pid,
      was_alive: true,
      message: `Daemon pid ${ep.pid} did not exit after SIGTERM/SIGKILL.`,
    };
  }

  return {
    stopped: true,
    pid: ep.pid,
    was_alive: true,
    message: `Stopped daemon pid ${ep.pid}.`,
  };
}