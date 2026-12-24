import { describe, expect, it } from "vitest";

import { parsePanelView } from "./parse-utils.js";

describe("parsePanelView", () => {
  it("maps session sidebar view alias to detail", () => {
    expect(parsePanelView("session")).toBe("detail");
    expect(parsePanelView("dashboard")).toBe("dashboard");
  });
});