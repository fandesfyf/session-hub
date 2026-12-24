import { describe, expect, it } from "vitest";

import { stripCursorUserMessageDecorations } from "./cursor.js";

describe("stripCursorUserMessageDecorations", () => {
  it("removes timestamp and user_query wrappers", () => {
    const text = stripCursorUserMessageDecorations(
      `<timestamp>Friday Dec 25</timestamp>\n<user_query>\nFix the build\n</user_query>`,
    );
    expect(text).toBe("Fix the build");
  });
});