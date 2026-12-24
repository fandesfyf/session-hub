import { describe, expect, it } from "vitest";

import { debugLog } from "./logger.js";

describe("debugLog", () => {
  it("does not throw without VS Code output channel", () => {
    expect(() => debugLog("test line")).not.toThrow();
  });
});