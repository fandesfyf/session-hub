import fs from "node:fs";
import path from "node:path";

import { resolveDataDir } from "./db/paths.js";

export interface DaemonEndpoint {
  host: string;
  port: number;
  token: string;
  pid: number;
}

export function daemonEndpointPath(): string {
  return path.join(resolveDataDir(), "daemon.endpoint.json");
}

export function daemonSpawnLockPath(): string {
  return path.join(resolveDataDir(), "daemon.spawn.lock");
}

export function readDaemonEndpoint(): DaemonEndpoint | undefined {
  try {
    const raw = fs.readFileSync(daemonEndpointPath(), "utf8");
    const o = JSON.parse(raw) as Partial<DaemonEndpoint>;
    if (
      typeof o.port !== "number" ||
      o.port <= 0 ||
      typeof o.token !== "string" ||
      o.token.length < 8 ||
      typeof o.pid !== "number" ||
      o.pid <= 0
    ) {
      return undefined;
    }
    const host = o.host === "localhost" ? "127.0.0.1" : (o.host ?? "127.0.0.1");
    return { host, port: o.port, token: o.token, pid: o.pid };
  } catch {
    return undefined;
  }
}

export function writeDaemonEndpoint(ep: DaemonEndpoint): void {
  const dir = resolveDataDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(daemonEndpointPath(), JSON.stringify(ep), { mode: 0o600 });
}

export function clearDaemonEndpointIfPid(pid: number): void {
  const cur = readDaemonEndpoint();
  if (cur?.pid === pid) {
    try {
      fs.unlinkSync(daemonEndpointPath());
    } catch {
      /* ignore */
    }
  }
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

/** Returns true when the recorded daemon responds and reports the same pid. */
export async function probeDaemonHealth(
  ep: DaemonEndpoint,
  fetchImpl?: FetchLike,
): Promise<boolean> {
  const fetchFn = fetchImpl ?? globalThis.fetch.bind(globalThis);
  try {
    const host = ep.host === "localhost" ? "127.0.0.1" : ep.host;
    const res = await fetchFn(`http://${host}:${ep.port}/health`, {
      headers: { Authorization: `Bearer ${ep.token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(2_000),
    });
    if (!res.ok) {
      return false;
    }
    const body = (await res.json()) as {
      ok?: boolean;
      data?: { pid?: number };
    };
    return body.ok === true && body.data?.pid === ep.pid;
  } catch {
    return false;
  }
}

export function tryAcquireDaemonSpawnLock(): number | undefined {
  const lock = daemonSpawnLockPath();
  fs.mkdirSync(resolveDataDir(), { recursive: true });
  try {
    const fd = fs.openSync(lock, "wx");
    return fd;
  } catch {
    return undefined;
  }
}

export function releaseDaemonSpawnLock(fd: number | undefined): void {
  if (fd !== undefined) {
    try {
      fs.closeSync(fd);
    } catch {
      /* ignore */
    }
  }
  try {
    fs.unlinkSync(daemonSpawnLockPath());
  } catch {
    /* ignore */
  }
}