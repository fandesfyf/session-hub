import { describe, expect, it } from "vitest";

import { enrichSessions, filterSessionsByQuery } from "./sessions-enrich.js";

describe("enrichSessions", () => {
  it("adds project_path and meta flags", () => {
    const store = {
      get: () => ({ pinned: true, hidden: false }),
    };
    const rows = enrichSessions(
      [
        {
          session_id: "codex:1",
          provider: "codex",
          title: "t",
          cwd: "/proj",
          last_modified: "2026-01-01T00:00:00Z",
        },
      ],
      store as never,
    );
    expect(rows[0]?.project_path).toBe("/proj");
    expect(rows[0]?.pinned).toBe(true);
  });
});

describe("filterSessionsByQuery", () => {
  it("filters by title", () => {
    const out = filterSessionsByQuery(
      [
        {
          session_id: "codex:a",
          provider: "codex",
          title: "hello world",
          last_modified: "",
        },
      ],
      "hello",
    );
    expect(out).toHaveLength(1);
  });
});