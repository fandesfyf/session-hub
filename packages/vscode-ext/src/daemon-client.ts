import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { debugLog } from "./logger.js";

import {
  clearDaemonEndpointIfPid,
  isProcessAlive,
  probeDaemonHealth,
  readDaemonEndpoint,
  releaseDaemonSpawnLock,
  tryAcquireDaemonSpawnLock,
  writeDaemonEndpoint,
  ApplyChangeRequestSchema,
  ApplyChangeResponseSchema,
  ArchiveRequestSchema,
  ArchiveResponseSchema,
  ExportRequestSchema,
  ExportResponseSchema,
  FileTimelineRequestSchema,
  FileTimelineResponseSchema,
  ForkRequestSchema,
  ForkResponseSchema,
  GetContextRequestSchema,
  GetContextResponseSchema,
  GetSessionChangesRequestSchema,
  GetSessionChangesResponseSchema,
  GetSessionResponseSchema,
  GrepRequestSchema,
  GrepResponseSchema,
  HealthResponseSchema,
  IndexStatusResponseSchema,
  ListSessionsQuerySchema,
  ListSessionsResponseSchema,
  ReindexRequestSchema,
  ReindexResponseSchema,
  SearchSessionsRequestSchema,
  SearchSessionsResponseSchema,
  SessionMetaRequestSchema,
  SessionMetaResponseSchema,
  QuotaRefreshRequestSchema,
  QuotaRefreshResponseSchema,
  UsageQuerySchema,
  UsageResponseSchema,
  type ProviderId,
  type SessionId,
} from "@session-hub/core";

export interface DaemonReadyInfo {
  host: string;
  port: number;
  token: string;
  pid: number;
}

export class DaemonError extends Error {
  readonly code: string;
  readonly details: unknown;

  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = "DaemonError";
    this.code = code;
    this.details = details;
  }
}

export function parseDaemonReadyLine(line: string): DaemonReadyInfo {
  const trimmed = line.trim();
  if (!trimmed) {
    throw new Error("Empty daemon ready line");
  }
  const parsed = JSON.parse(trimmed) as Partial<DaemonReadyInfo>;
  if (typeof parsed.host !== "string") {
    throw new Error(`Unexpected daemon host: ${String(parsed.host)}`);
  }
  if (typeof parsed.port !== "number" || parsed.port <= 0) {
    throw new Error("Invalid daemon port in ready line");
  }
  if (typeof parsed.token !== "string" || parsed.token.length < 8) {
    throw new Error("Invalid daemon token in ready line");
  }
  if (typeof parsed.pid !== "number" || parsed.pid <= 0) {
    throw new Error("Invalid daemon pid in ready line");
  }
  return {
    host: parsed.host === "localhost" ? "127.0.0.1" : parsed.host!,
    port: parsed.port,
    token: parsed.token,
    pid: parsed.pid,
  };
}

export function bearerAuthHeader(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

/** Transport errors that may clear after re-reading daemon.endpoint.json. */
export function isReconnectableDaemonTransportError(err: unknown): boolean {
  if (err instanceof DaemonError) {
    if (err.code === "timeout") {
      return false;
    }
    return err.code === "unauthorized";
  }
  if (err instanceof Error && err.name === "AbortError") {
    return false;
  }
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: string }).code)
      : "";
  if (code === "ECONNREFUSED" || code === "ECONNRESET" || code === "EPIPE") {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/timed out after \d+ms/i.test(msg)) {
    return false;
  }
  return /fetch failed|ECONNREFUSED|socket hang up/i.test(msg);
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface DaemonHttpClientOptions {
  baseUrl: string;
  token: string;
  fetchImpl?: FetchLike;
}

/** Low-level JSON RPC over the daemon HTTP API (testable without VS Code). */
export class DaemonHttpClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: DaemonHttpClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.token = options.token;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  async requestJson<T>(
    method: string,
    path: string,
    body?: unknown,
    query?: Record<string, string | number | boolean | undefined>,
    options?: {
      timeoutMs?: number | undefined;
      signal?: AbortSignal | undefined;
    },
  ): Promise<T> {
    const url = new URL(path, this.baseUrl);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined) {
          url.searchParams.set(k, String(v));
        }
      }
    }
    const headers: Record<string, string> = {
      ...bearerAuthHeader(this.token),
      Accept: "application/json",
    };
    let payload: string | undefined;
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const timeoutMs = options?.timeoutMs ?? 15_000;
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (options?.signal) {
      if (options.signal.aborted) {
        controller.abort();
      } else {
        options.signal.addEventListener("abort", onAbort, { once: true });
      }
    }
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(url.toString(), {
        method,
        headers,
        body: payload,
        signal: controller.signal,
      });
    } catch (e) {
      if (controller.signal.aborted) {
        throw new DaemonError(
          "timeout",
          `Daemon request timed out after ${timeoutMs}ms`,
        );
      }
      throw e;
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener("abort", onAbort);
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new DaemonError(
        "invalid_json",
        `Daemon returned non-JSON (${res.status})`,
      );
    }
    const envelope = json as {
      ok?: boolean;
      data?: T;
      error?: { code: string; message: string; details?: unknown };
    };
    if (envelope.ok !== true) {
      const err = envelope.error;
      throw new DaemonError(
        err?.code ?? "daemon_error",
        err?.message ?? `HTTP ${res.status}`,
        err?.details,
      );
    }
    if (!res.ok) {
      throw new DaemonError(
        "http_error",
        `Unexpected HTTP ${res.status}`,
        envelope,
      );
    }
    return envelope.data as T;
  }
}

export interface ResolveShubPathOptions {
  configuredPath?: string | undefined;
  workspaceRoots: readonly string[];
  extensionPath: string;
}

export function resolveShubExecutable(
  options: ResolveShubPathOptions,
): string {
  const candidates: string[] = [];
  if (options.configuredPath?.trim()) {
    candidates.push(options.configuredPath.trim());
  }
  for (const root of options.workspaceRoots) {
    candidates.push(
      path.join(root, "packages", "cli", "bin", "shub"),
      path.join(root, "packages", "cli", "dist", "index.js"),
    );
  }
  candidates.push(
    path.join(options.extensionPath, "..", "..", "cli", "bin", "shub"),
    "shub",
  );
  for (const c of candidates) {
    if (c === "shub") {
      return c;
    }
    try {
      if (fs.existsSync(c)) {
        return c;
      }
    } catch {
      /* ignore */
    }
  }
  return "shub";
}

export interface DaemonClientOptions {
  resolveShub: () => string;
  spawnProcess?: typeof spawn;
  fetchImpl?: FetchLike;
  onReady?: (info: DaemonReadyInfo) => void;
  backgroundIndex?: () => boolean;
  maxLoadRatio?: () => number;
}

export class DaemonClient {
  private readonly resolveShub: () => string;
  private readonly spawnProcess: typeof spawn;
  private readonly fetchImpl: FetchLike | undefined;
  private readonly onReady: ((info: DaemonReadyInfo) => void) | undefined;
  private readonly backgroundIndex: () => boolean;
  private readonly maxLoadRatio: () => number;

  private child: ChildProcess | undefined;
  private adoptedDaemon = false;
  private ready: DaemonReadyInfo | undefined;
  private http: DaemonHttpClient | undefined;
  private startPromise: Promise<void> | undefined;
  private lifecycleTail: Promise<void> = Promise.resolve();
  private stopping = false;

  private async withLifecycle<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.lifecycleTail;
    let release!: () => void;
    this.lifecycleTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  constructor(options: DaemonClientOptions) {
    this.resolveShub = options.resolveShub;
    this.spawnProcess = options.spawnProcess ?? spawn;
    this.fetchImpl = options.fetchImpl;
    this.onReady = options.onReady;
    this.backgroundIndex = options.backgroundIndex ?? (() => true);
    this.maxLoadRatio = options.maxLoadRatio ?? (() => 0.75);
  }

  isConnected(): boolean {
    return this.http !== undefined;
  }

  getReadyInfo(): DaemonReadyInfo | undefined {
    return this.ready;
  }

  async ensureStarted(): Promise<DaemonHttpClient> {
    return this.withLifecycle(async () => {
      if (this.http && !this.stopping) {
        try {
          await this.health(5_000);
          return this.http;
        } catch (err) {
          // Do not SIGTERM a live daemon just because /health timed out during a heavy scan.
          const isTimeout =
            err instanceof Error &&
            (err.name === "AbortError" || /timeout|timed out|abort/i.test(err.message));
          const alive =
            (this.child && this.child.exitCode === null && this.child.pid !== undefined && isProcessAlive(this.child.pid)) ||
            (this.ready?.pid !== undefined && isProcessAlive(this.ready.pid));
          if (isTimeout && alive) {
            debugLog(`daemon health timeout while alive pid=${this.ready?.pid ?? this.child?.pid ?? "?"}; keeping daemon`);
            return this.http;
          }
          await this.stopInternal();
        }
      }
      if (!this.startPromise) {
        this.startPromise = this.start().finally(() => {
          this.startPromise = undefined;
        });
      }
      await this.startPromise;
      if (!this.http) {
        throw new Error("Daemon failed to start");
      }
      return this.http;
    });
  }

  /** Re-adopt from endpoint, start if needed, restart on persistent failure. */
  async reconnect(): Promise<void> {
    if (this.http) {
      try {
        await this.health(3_000);
        return;
      } catch {
        await this.withLifecycle(async () => {
          await this.stopInternal();
        });
      }
    }
    try {
      await this.ensureStarted();
      await this.health(5_000);
    } catch {
      await this.restart();
    }
  }

  async restart(): Promise<void> {
    await this.withLifecycle(async () => {
      // Also stop an adopted or orphaned daemon recorded in daemon.endpoint.json.
      const ep = readDaemonEndpoint();
      const ownsEp = this.child?.pid !== undefined && ep?.pid === this.child.pid;
      if (ep && !ownsEp && isProcessAlive(ep.pid)) {
        try {
          process.kill(ep.pid, "SIGTERM");
          await new Promise<void>((r) => setTimeout(r, 400));
          if (isProcessAlive(ep.pid)) {
            process.kill(ep.pid, "SIGKILL");
          }
        } catch {
          // ignore if already gone
        }
        clearDaemonEndpointIfPid(ep.pid);
      }
      await this.stopInternal();
      if (!this.startPromise) {
        this.startPromise = this.start().finally(() => {
          this.startPromise = undefined;
        });
      }
      await this.startPromise;
      if (!this.http) {
        throw new Error("Daemon failed to start");
      }
    });
  }

  async stop(): Promise<void> {
    // Window close/reload only detaches; the standalone daemon stays alive for
    // other IDE windows, shub CLI, and MCP clients. Use restart() to replace it.
    await this.withLifecycle(async () => {
      this.stopping = true;
      if (this.startPromise) {
        await this.startPromise.catch(() => {});
      }
      this.http = undefined;
      this.ready = undefined;
      this.child = undefined;
      this.adoptedDaemon = false;
      this.startPromise = undefined;
      this.stopping = false;
    });
  }

  private async stopInternal(): Promise<void> {
    this.stopping = true;
    if (this.startPromise) {
      await this.startPromise.catch(() => {});
    }
    this.http = undefined;
    this.ready = undefined;
    const proc = this.child;
    const adopted = this.adoptedDaemon;
    this.child = undefined;
    this.adoptedDaemon = false;
    this.startPromise = undefined;
    if (!proc) {
      if (!adopted) {
        this.http = undefined;
        this.ready = undefined;
      }
      this.stopping = false;
      return;
    }
    try {
      proc.stdin?.end();
    } catch {
      /* ignore */
    }
    if (proc.exitCode !== null || proc.signalCode !== null) {
      this.stopping = false;
      return;
    }
    if (proc.pid && !proc.killed) {
      debugLog(`daemon stop pid=${proc.pid}`);
      clearDaemonEndpointIfPid(proc.pid);
      proc.kill("SIGTERM");
      await new Promise<void>((resolve) => {
        const t = setTimeout(() => {
          try {
            if (proc.exitCode === null && proc.signalCode === null) {
              proc.kill("SIGKILL");
            }
          } catch {
            /* ignore */
          }
          resolve();
        }, 2_000);
        proc.once("exit", (code, signal) => {
          clearTimeout(t);
          debugLog(
            `daemon exit pid=${proc.pid} code=${String(code)} signal=${String(signal)}`,
          );
          resolve();
        });
      });
    }
    this.stopping = false;
  }

  private async tryAdoptExistingDaemon(): Promise<boolean> {
    const ep = readDaemonEndpoint();
    if (!ep || !isProcessAlive(ep.pid)) {
      return false;
    }
    const ok = await probeDaemonHealth(ep, this.fetchImpl);
    if (!ok) {
      return false;
    }
    const host = ep.host === "localhost" ? "127.0.0.1" : ep.host;
    this.ready = { host, port: ep.port, token: ep.token, pid: ep.pid };
    this.http = new DaemonHttpClient({
      baseUrl: `http://${host}:${ep.port}`,
      token: ep.token,
      fetchImpl: this.fetchImpl,
    });
    this.adoptedDaemon = true;
    this.child = undefined;
    debugLog(`daemon adopt port=${ep.port} pid=${ep.pid}`);
    this.onReady?.(this.ready);
    return true;
  }

  private async start(): Promise<void> {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      if (await this.tryAdoptExistingDaemon()) {
        return;
      }
      const lockFd = tryAcquireDaemonSpawnLock();
      if (lockFd !== undefined) {
        try {
          if (await this.tryAdoptExistingDaemon()) {
            return;
          }
          await this.spawnDaemonChild();
          return;
        } finally {
          releaseDaemonSpawnLock(lockFd);
        }
      }
      await new Promise<void>((r) => setTimeout(r, 200));
    }
    await this.spawnDaemonChild();
  }

  private async spawnDaemonChild(): Promise<void> {
    const shub = this.resolveShub();
    const isNodeEntry = shub.endsWith(".js");
    const serveArgs = this.backgroundIndex() ? ["serve", "--watch"] : ["serve"];
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      SESSION_HUB_MAX_LOAD_RATIO: String(this.maxLoadRatio()),
    };
    const spawnOpts: SpawnOptions = {
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env,
    };
    const spawnStarted = Date.now();
    const proc: ChildProcess = isNodeEntry
      ? this.spawnProcess(process.execPath, [shub, ...serveArgs], spawnOpts)
      : this.spawnProcess(shub, serveArgs, spawnOpts);

    this.child = proc;
    this.adoptedDaemon = false;
    debugLog(
      `daemon spawn pid=${proc.pid ?? "?"} args=${isNodeEntry ? `${process.execPath} ${shub}` : shub} ${serveArgs.join(" ")}`,
    );
    proc.on("exit", (code, signal) => {
      debugLog(
        `daemon child exit pid=${proc.pid ?? "?"} code=${String(code)} signal=${String(signal)}`,
      );
      if (this.child === proc) {
        this.child = undefined;
        this.http = undefined;
        this.ready = undefined;
        if (!this.stopping) {
          this.startPromise = undefined;
        }
      }
    });
    proc.stderr?.on("data", (c) => {
      for (const line of c
        .toString("utf8")
        .split("\n")
        .map((s: string) => s.trim())
        .filter(Boolean)) {
        debugLog(`[daemon] ${line}`);
      }
    });
    let readyLine: string;
    try {
      readyLine = await new Promise<string>((resolve, reject) => {
        let settled = false;
        const fail = (err: Error) => {
          if (settled) {
            return;
          }
          settled = true;
          reject(err);
        };
        const onData = (chunk: Buffer) => {
          const line = chunk.toString("utf8").split("\n")[0] ?? "";
          if (line.trim()) {
            settled = true;
            proc.stdout?.off("data", onData);
            resolve(line);
          }
        };
        proc.stdout?.on("data", onData);
        const onStderrReady = (c: Buffer) => {
          const msg = c.toString("utf8");
          if (msg.includes("Error")) {
            proc.stderr?.off("data", onStderrReady);
            fail(new Error(msg.trim()));
          }
        };
        proc.stderr?.on("data", onStderrReady);
        proc.on("error", fail);
        proc.on("exit", (code, signal) => {
          if (!settled) {
            fail(
              new Error(
                `shub serve exited early (code=${String(code)} signal=${String(signal)})`,
              ),
            );
          }
        });
        setTimeout(() => {
          fail(new Error("Timed out waiting for daemon ready line"));
        }, 60_000);
      });
    } catch (e) {
      this.killSpawnedChild(proc);
      throw e;
    }

    const info = parseDaemonReadyLine(readyLine);
    this.ready = info;
    this.http = new DaemonHttpClient({
      baseUrl: `http://${info.host}:${info.port}`,
      token: info.token,
      fetchImpl: this.fetchImpl,
    });
    writeDaemonEndpoint({
      host: info.host,
      port: info.port,
      token: info.token,
      pid: info.pid,
    });
    debugLog(
      `daemon ready port=${info.port} pid=${info.pid} ${Date.now() - spawnStarted}ms`,
    );
    // Detach stdio handles so closing or reloading this window does not affect the daemon.
    try {
      proc.stdout?.destroy?.();
      proc.stderr?.destroy?.();
      proc.unref?.();
    } catch {
      /* ignore */
    }
    this.onReady?.(info);
    await this.health(5_000);
  }

  private killSpawnedChild(proc: ChildProcess): void {
    try {
      proc.stdin?.end();
    } catch {
      /* ignore */
    }
    if (!proc.killed && proc.exitCode === null) {
      proc.kill("SIGTERM");
      setTimeout(() => {
        if (!proc.killed && proc.exitCode === null) {
          proc.kill("SIGKILL");
        }
      }, 2_000).unref?.();
    }
    if (this.child === proc) {
      this.child = undefined;
    }
  }

  private async api(): Promise<DaemonHttpClient> {
    if (this.http && !this.stopping) {
      return this.http;
    }
    return this.ensureStarted();
  }

  /** Rebind HTTP client to current daemon.endpoint.json without killing standalone daemon. */
  private async reconnectTransport(): Promise<void> {
    debugLog("daemon transport stale; re-reading endpoint");
    const wasSpawnedChild = this.child && !this.adoptedDaemon;
    this.http = undefined;
    this.ready = undefined;
    this.adoptedDaemon = false;
    if (wasSpawnedChild) {
      this.child = undefined;
    }
    if (await this.tryAdoptExistingDaemon()) {
      return;
    }
    if (!this.startPromise) {
      this.startPromise = this.start().finally(() => {
        this.startPromise = undefined;
      });
    }
    await this.startPromise;
    if (!this.http) {
      throw new Error("Daemon reconnect failed");
    }
  }

  private async withClient<T>(
    run: (client: DaemonHttpClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const client = await this.api();
      try {
        return await run(client);
      } catch (err) {
        if (attempt === 0 && isReconnectableDaemonTransportError(err)) {
          await this.reconnectTransport();
          continue;
        }
        throw err;
      }
    }
    throw new Error("Daemon request failed after reconnect");
  }

  async health(timeoutMs = 5_000) {
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("GET", "/health", undefined, undefined, {
        timeoutMs,
      }),
    );
    return HealthResponseSchema.parse(data);
  }

  async indexStatus() {
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("GET", "/index/status"),
    );
    return IndexStatusResponseSchema.parse(data);
  }

  async listRecent(query: {
    cwd?: string;
    tool?: ProviderId;
    limit?: number;
    offset?: number;
    include_hidden?: boolean;
  }) {
    const parsed = ListSessionsQuerySchema.parse(query);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("GET", "/sessions/recent", undefined, {
        cwd: parsed.cwd,
        tool: parsed.tool,
        limit: parsed.limit,
        offset: parsed.offset,
        include_hidden: parsed.include_hidden,
      }),
    );
    return ListSessionsResponseSchema.parse(data);
  }

  async search(body: {
    query: string;
    mode?: "quick" | "deep";
    cursor?: string;
    tool?: ProviderId;
    cwd?: string;
    timeframe?: string;
    limit?: number;
  }) {
    const req = SearchSessionsRequestSchema.parse(body);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/sessions/search", req, undefined, {
        timeoutMs: 10_000,
      }),
    );
    return SearchSessionsResponseSchema.parse(data);
  }

  async getSession(
    sessionId: SessionId,
    query?: {
      cursor?: string;
      turn?: number;
      max_chars?: number;
      turn_limit?: number;
      max_tool_chars?: number;
    },
    options?: { timeoutMs?: number },
  ) {
    const path = `/sessions/${encodeURIComponent(sessionId)}`;
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("GET", path, undefined, query, {
        timeoutMs: options?.timeoutMs ?? 15_000,
      }),
    );
    return GetSessionResponseSchema.parse(data);
  }

  async getContext(body: Parameters<typeof GetContextRequestSchema.parse>[0]) {
    const req = GetContextRequestSchema.parse(body);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/sessions/context", req),
    );
    return GetContextResponseSchema.parse(data);
  }

  async getChanges(
    body: Parameters<typeof GetSessionChangesRequestSchema.parse>[0],
  ) {
    const req = GetSessionChangesRequestSchema.parse(body);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/sessions/changes", req),
    );
    return GetSessionChangesResponseSchema.parse(data);
  }

  async fileTimeline(
    body: Parameters<typeof FileTimelineRequestSchema.parse>[0],
  ) {
    const req = FileTimelineRequestSchema.parse(body);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/timeline/file", req),
    );
    return FileTimelineResponseSchema.parse(data);
  }

  async grep(body: Parameters<typeof GrepRequestSchema.parse>[0]) {
    const req = GrepRequestSchema.parse(body);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/grep", req),
    );
    return GrepResponseSchema.parse(data);
  }

  async usage(query?: Parameters<typeof UsageQuerySchema.parse>[0]) {
    const q = UsageQuerySchema.parse(query ?? {});
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("GET", "/usage", undefined, {
        from: q.from,
        to: q.to,
        cwd: q.cwd,
        group_by: q.group_by,
      }),
    );
    return UsageResponseSchema.parse(data);
  }

  async quotaRefresh(body?: Parameters<typeof QuotaRefreshRequestSchema.parse>[0]) {
    const req = QuotaRefreshRequestSchema.parse(body ?? {});
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/quota/refresh", req, undefined, {
        timeoutMs: 12_000,
      }),
    );
    return QuotaRefreshResponseSchema.parse(data);
  }

  async meta(body: Parameters<typeof SessionMetaRequestSchema.parse>[0]) {
    const req = SessionMetaRequestSchema.parse(body);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/meta", req),
    );
    return SessionMetaResponseSchema.parse(data);
  }

  async archive(body: Parameters<typeof ArchiveRequestSchema.parse>[0]) {
    const req = ArchiveRequestSchema.parse(body);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/archive", req),
    );
    return ArchiveResponseSchema.parse(data);
  }

  async exportSessions(
    body: Parameters<typeof ExportRequestSchema.parse>[0],
  ) {
    const req = ExportRequestSchema.parse(body);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/export", req),
    );
    return ExportResponseSchema.parse(data);
  }

  async fork(body: Parameters<typeof ForkRequestSchema.parse>[0]) {
    const req = ForkRequestSchema.parse(body);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/fork", req),
    );
    return ForkResponseSchema.parse(data);
  }

  async reindex(body?: Parameters<typeof ReindexRequestSchema.parse>[0]) {
    const req = ReindexRequestSchema.parse(body ?? {});
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/reindex", req),
    );
    return ReindexResponseSchema.parse(data);
  }

  async applyChange(body: Parameters<typeof ApplyChangeRequestSchema.parse>[0]) {
    const req = ApplyChangeRequestSchema.parse(body);
    const data = await this.withClient((client) =>
      client.requestJson<unknown>("POST", "/apply", req),
    );
    return ApplyChangeResponseSchema.parse(data);
  }
}