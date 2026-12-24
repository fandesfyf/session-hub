import { describe, expect, it, vi } from "vitest";

import {
  DaemonError,
  DaemonHttpClient,
  bearerAuthHeader,
  parseDaemonReadyLine,
} from "./daemon-client.js";

describe("parseDaemonReadyLine", () => {
  it("parses valid JSON line", () => {
    const info = parseDaemonReadyLine(
      '{"host":"127.0.0.1","port":38441,"token":"abc12345","pid":4242}\n',
    );
    expect(info).toEqual({
      host: "127.0.0.1",
      port: 38441,
      token: "abc12345",
      pid: 4242,
    });
  });

  it("rejects missing token", () => {
    expect(() =>
      parseDaemonReadyLine('{"host":"127.0.0.1","port":1,"pid":1}'),
    ).toThrow(/token/i);
  });
});

describe("bearerAuthHeader", () => {
  it("sets Authorization Bearer", () => {
    expect(bearerAuthHeader("secret")).toEqual({
      Authorization: "Bearer secret",
    });
  });
});

describe("DaemonHttpClient", () => {
  it("sends Bearer and unwraps ok data", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.headers).toMatchObject({
        Authorization: "Bearer tok",
      });
      return new Response(JSON.stringify({ ok: true, data: { status: "ok" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const client = new DaemonHttpClient({
      baseUrl: "http://127.0.0.1:9",
      token: "tok",
      fetchImpl,
    });
    const data = await client.requestJson<{ status: string }>("GET", "/health");
    expect(data.status).toBe("ok");
  });

  it("times out when fetch does not complete", async () => {
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        signal?.addEventListener(
          "abort",
          () => reject(new DOMException("Aborted", "AbortError")),
          { once: true },
        );
      });
    });
    const client = new DaemonHttpClient({
      baseUrl: "http://127.0.0.1:9",
      token: "tok",
      fetchImpl,
    });
    await expect(
      client.requestJson("GET", "/health", undefined, undefined, {
        timeoutMs: 30,
      }),
    ).rejects.toMatchObject({ code: "timeout" });
  });

  it("aborts when external AbortSignal fires", async () => {
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        signal?.addEventListener(
          "abort",
          () => reject(new DOMException("Aborted", "AbortError")),
          { once: true },
        );
      });
    });
    const client = new DaemonHttpClient({
      baseUrl: "http://127.0.0.1:9",
      token: "tok",
      fetchImpl,
    });
    const ac = new AbortController();
    const pending = client.requestJson("GET", "/health", undefined, undefined, {
      timeoutMs: 60_000,
      signal: ac.signal,
    });
    ac.abort();
    await expect(pending).rejects.toMatchObject({ code: "timeout" });
  });

  it("throws DaemonError on ok:false", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        ok: false,
        error: { code: "unauthorized", message: "nope" },
      }),
    );
    const client = new DaemonHttpClient({
      baseUrl: "http://127.0.0.1:9",
      token: "bad",
      fetchImpl,
    });
    await expect(client.requestJson("GET", "/health")).rejects.toBeInstanceOf(
      DaemonError,
    );
  });
});