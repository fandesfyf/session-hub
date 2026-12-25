import { describe, expect, it } from "vitest";

import { shouldApplySessionPayload } from "./session-open-guard.js";

describe("shouldApplySessionPayload", () => {
  const id = "cursor:abc" as const;

  it("accepts matching session and request id", () => {
    expect(
      shouldApplySessionPayload({
        messageSessionId: id,
        messageRequestId: "r2",
        activeSessionId: id,
        openRequestId: "r2",
      }),
    ).toBe(true);
  });

  it("drops stale session id after user switched", () => {
    expect(
      shouldApplySessionPayload({
        messageSessionId: id,
        messageRequestId: "r1",
        activeSessionId: "codex:other",
        openRequestId: "r2",
      }),
    ).toBe(false);
  });

  it("drops outdated request id for same session", () => {
    expect(
      shouldApplySessionPayload({
        messageSessionId: id,
        messageRequestId: "r1",
        activeSessionId: id,
        openRequestId: "r2",
      }),
    ).toBe(false);
  });

  it("allows when host omitted request id", () => {
    expect(
      shouldApplySessionPayload({
        messageSessionId: id,
        activeSessionId: id,
        openRequestId: "r2",
      }),
    ).toBe(true);
  });
});