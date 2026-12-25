import { describe, expect, it } from "vitest";
import {
  shouldShowSessionsEmptyHint,
  shouldShowSessionsInitialLoading,
} from "./session-list-loading.js";

describe("session list loading UI", () => {
  it("shows spinner only on cold load", () => {
    expect(shouldShowSessionsInitialLoading(0, true, false)).toBe(true);
    expect(shouldShowSessionsInitialLoading(0, true, true)).toBe(false);
    expect(shouldShowSessionsInitialLoading(3, true, false)).toBe(false);
  });

  it("shows empty hint only after a completed fetch with no rows", () => {
    expect(shouldShowSessionsEmptyHint(0, false, true)).toBe(true);
    expect(shouldShowSessionsEmptyHint(0, true, true)).toBe(false);
    expect(shouldShowSessionsEmptyHint(0, false, false)).toBe(false);
  });
});