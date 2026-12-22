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