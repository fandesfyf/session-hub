import { describe, expect, it } from "vitest";

import { parseInboundWebviewMessage } from "./inbound-message.js";

describe("parseInboundWebviewMessage", () => {
  it("parses official init", () => {
    const r = parseInboundWebviewMessage({ type: "init", requestId: "a" });
    expect(r.kind).toBe("official");
    if (r.kind === "official") {
      expect(r.message.type).toBe("init");
    }
  });

  it("parses usage/fetch with timeframe", () => {
    const r = parseInboundWebviewMessage({
      type: "usage/fetch",
      requestId: "u7",
      timeframe: "7d",
    });
    expect(r.kind).toBe("extension");
    if (r.kind === "extension" && r.message.type === "usage/fetch") {
      expect(r.message.timeframe).toBe("7d");
    }
  });

  it("parses usage/fetch extension message", () => {
    const r = parseInboundWebviewMessage({ type: "usage/fetch", requestId: "u1" });
    expect(r).toEqual({
      kind: "extension",
      message: { type: "usage/fetch", requestId: "u1" },
    });
  });

  it("parses changes/load", () => {
    const r = parseInboundWebviewMessage({
      type: "changes/load",
      sessionId: "codex:abc",
      format: "diff",
      file: "/tmp/x.ts",
    });
    expect(r.kind).toBe("extension");
    if (r.kind === "extension") {
      expect(r.message.type).toBe("changes/load");
    }
  });

  it("parses setup/status", () => {
    const r = parseInboundWebviewMessage({ type: "setup/status", requestId: "s1" });
    expect(r).toEqual({
      kind: "extension",
      message: { type: "setup/status", requestId: "s1" },
    });
  });

  it("parses panel/open", () => {
    const r = parseInboundWebviewMessage({
      type: "panel/open",
      view: "dashboard",
    });
    expect(r.kind).toBe("extension");
    if (r.kind === "extension") {
      expect(r.message.type).toBe("panel/open");
    }
  });

  it("parses panel/open with session view alias", () => {
    const r = parseInboundWebviewMessage({
      type: "panel/open",
      view: "session",
      sessionId: "codex:abc",
    });
    expect(r.kind).toBe("extension");
    if (r.kind === "extension" && r.message.type === "panel/open") {
      expect(r.message.view).toBe("detail");
      expect(r.message.sessionId).toBe("codex:abc");
    }
  });

  it("parses extended sessions/list", () => {
    const r = parseInboundWebviewMessage({
      type: "sessions/list",
      limit: 500,
      includeHidden: true,
    });
    expect(r.kind).toBe("extension");
  });

  it("parses agents/scan", () => {
    const r = parseInboundWebviewMessage({ type: "agents/scan", requestId: "a1" });
    expect(r).toEqual({
      kind: "extension",
      message: { type: "agents/scan", requestId: "a1" },
    });
  });

  it("parses host/open-file", () => {
    const r = parseInboundWebviewMessage({
      type: "host/open-file",
      path: "/tmp/rules.md",
    });
    expect(r.kind).toBe("extension");
    if (r.kind === "extension") {
      expect(r.message).toEqual({ type: "host/open-file", path: "/tmp/rules.md", requestId: undefined });
    }
  });

  it("parses host/rename", () => {
    const r = parseInboundWebviewMessage({
      type: "host/rename",
      sessionId: "claude:xyz",
      title: "Current",
    });
    expect(r).toMatchObject({
      kind: "extension",
      message: {
        type: "host/rename",
        sessionId: "claude:xyz",
        title: "Current",
      },
    });
  });

  it("parses host/resume with copyOnly", () => {
    const r = parseInboundWebviewMessage({
      type: "host/resume",
      sessionId: "claude:xyz",
      copyOnly: true,
    });
    expect(r).toMatchObject({
      kind: "extension",
      message: { type: "host/resume", copyOnly: true },
    });
  });
});