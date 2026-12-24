import { describe, expect, it } from "vitest";

import type { SessionAnchor } from "../types.js";
import { sortSessionAnchors } from "./session-list-sort.js";

function anchor(partial: Partial<SessionAnchor> & Pick<SessionAnchor, "session_id" | "title">): SessionAnchor {
  return {
    provider: "cursor",
    last_modified: "2026-01-01T00:00:00Z",
    ...partial,
    session_id: partial.session_id,
    title: partial.title,
  };
}

describe("sortSessionAnchors", () => {
  const base = [
    anchor({
      session_id: "cursor:a",
      title: "a",
      last_modified: "2026-01-01T00:00:00Z",
      message_count: 2,
      files_changed: 1,
      file_size: 100,
    }),
    anchor({
      session_id: "cursor:b",
      title: "b",
      last_modified: "2026-01-03T00:00:00Z",
      message_count: 10,
      files_changed: 5,
      file_size: 50,
    }),
    anchor({
      session_id: "cursor:c",
      title: "c",
      last_modified: "2026-01-02T00:00:00Z",
      message_count: 5,
      files_changed: 0,
      file_size: 200,
    }),
  ];

  it("sorts by date newest first (default)", () => {
    expect(sortSessionAnchors(base).map((s) => s.session_id)).toEqual([
      "cursor:b",
      "cursor:c",
      "cursor:a",
    ]);
  });

  it("sorts by messages ascending and file size descending", () => {
    expect(sortSessionAnchors(base, "messages-asc").map((s) => s.session_id)).toEqual([
      "cursor:a",
      "cursor:c",
      "cursor:b",
    ]);
    expect(sortSessionAnchors(base, "size-desc").map((s) => s.session_id)).toEqual([
      "cursor:c",
      "cursor:a",
      "cursor:b",
    ]);
  });

  it("sorts by changes descending", () => {
    expect(sortSessionAnchors(base, "changes-desc").map((s) => s.session_id)).toEqual([
      "cursor:b",
      "cursor:a",
      "cursor:c",
    ]);
  });
});