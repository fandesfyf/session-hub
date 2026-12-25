import { describe, expect, it } from "vitest";

import { createDataRevisionTracker } from "./data-revision.js";

describe("createDataRevisionTracker", () => {
  it("increments monotonically", () => {
    const rev = createDataRevisionTracker();
    expect(rev.value).toBe(0);
    rev.bump();
    expect(rev.value).toBe(1);
    rev.bumpIf(true);
    expect(rev.value).toBe(2);
    rev.bumpIf(false);
    expect(rev.value).toBe(2);
  });
});