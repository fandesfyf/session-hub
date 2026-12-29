import { describe, expect, it } from "vitest";

import {
  lineReferencesToolName,
  parseInclusiveIsoBound,
  textIndicatesError,
} from "./session-query-filters.js";

describe("session-query-filters", () => {
  it("parses ISO bounds", () => {
    expect(parseInclusiveIsoBound("2024-01-15", "since")).toMatch(/^2024-/);
    expect(parseInclusiveIsoBound("not-a-date", "since")).toBeUndefined();
  });

  it("detects error markers in text", () => {
    expect(textIndicatesError("turn interrupted")).toBe(true);
    expect(textIndicatesError("all good")).toBe(false);
  });

  it("matches tool names in JSONL lines", () => {
    const line = '{"type":"tool_call","name":"Write","args":{}}';
    expect(lineReferencesToolName(line, "Write")).toBe(true);
    expect(lineReferencesToolName(line, "Read")).toBe(false);
  });
});