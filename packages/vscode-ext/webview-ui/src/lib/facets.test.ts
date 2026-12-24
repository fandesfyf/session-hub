import { describe, expect, it } from "vitest";

import { providerLabel } from "./facets.js";

describe("providerLabel", () => {
  it("shows Cursor for cursor provider sessions", () => {
    expect(providerLabel("cursor")).toBe("Cursor");
  });
});