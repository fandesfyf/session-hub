import { describe, expect, it } from "vitest";

import {
  buildSessionFacets,
  enrichSessions,
  filterSessionsByModel,
  filterSessionsByQuery,
} from "./sessions-enrich.js";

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

describe("filterSessionsByModel", () => {
  it("filters exact model", () => {
    const out = filterSessionsByModel(
      [
        {
          session_id: "codex:a",
          provider: "codex",
          title: "a",
          model: "gpt-5",
          last_modified: "",
        },
        {
          session_id: "codex:b",
          provider: "codex",
          title: "b",
          model: "gpt-4",
          last_modified: "",
        },
      ],
      "gpt-5",
    );
    expect(out).toHaveLength(1);
    expect(out[0]?.model).toBe("gpt-5");
  });
});

describe("buildSessionFacets", () => {
  it("aggregates provider and models", () => {
    const facets = buildSessionFacets([
      {
        session_id: "codex:1",
        provider: "codex",
        title: "a",
        model: "m1",
        last_modified: "",
      },
      {
        session_id: "codex:2",
        provider: "codex",
        title: "b",
        model: "m1",
        last_modified: "",
      },
      {
        session_id: "claude:1",
        provider: "claude",
        title: "c",
        last_modified: "",
      },
    ]);
    expect(facets[0]?.provider).toBe("codex");
    expect(facets[0]?.count).toBe(2);
    expect(facets[0]?.models[0]?.model).toBe("m1");
    expect(facets[0]?.models[0]?.count).toBe(2);
  });
});