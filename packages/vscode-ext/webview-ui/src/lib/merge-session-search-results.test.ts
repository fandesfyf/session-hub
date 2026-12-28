import { describe, expect, it } from "vitest";

import type { SessionAnchor } from "../types.js";
import {
  mergeSessionSearchResults,
  sessionMatchesLocalFields,
  shouldRunSidebarSearchPreview,
  SIDEBAR_BODY_SEARCH_MIN_LEN,
} from "./merge-session-search-results.js";

const anchor = (id: string, title: string, extra?: Partial<SessionAnchor>): SessionAnchor => ({
  session_id: `cursor:${id}` as SessionAnchor["session_id"],
  provider: "cursor",
  title,
  last_modified: "2025-01-01T00:00:00Z",
  ...extra,
});

describe("shouldRunSidebarSearchPreview", () => {
  it("skips @file queries and short strings", () => {
    expect(shouldRunSidebarSearchPreview("")).toBe(false);
    expect(shouldRunSidebarSearchPreview("a")).toBe(false);
    expect(shouldRunSidebarSearchPreview("@foo")).toBe(false);
    expect(shouldRunSidebarSearchPreview("@")).toBe(false);
  });

  it(`runs at ${SIDEBAR_BODY_SEARCH_MIN_LEN}+ chars for plain text`, () => {
    expect(shouldRunSidebarSearchPreview("ab")).toBe(true);
    expect(shouldRunSidebarSearchPreview("业务线")).toBe(true);
  });
});

describe("mergeSessionSearchResults", () => {
  it("dedupes and prefers loaded row with remote preview for body-only local hit", () => {
    const loaded = anchor("1", "无关标题", { cwd: "/proj" });
    const loadedById = new Map([[loaded.session_id, loaded]]);
    const remote = anchor("1", "无关标题", { preview: "…业务线…" });
    const merged = mergeSessionSearchResults(loadedById, [], [remote], "业务线");
    expect(merged).toHaveLength(1);
    expect(merged[0]?.preview).toBe("…业务线…");
    expect(merged[0]?.cwd).toBe("/proj");
  });

  it("union local and remote-only sessions", () => {
    const a = anchor("a", "业务线规划");
    const b = anchor("b", "其它", { preview: "谈到业务线" });
    const loadedById = new Map([
      [a.session_id, a],
      [b.session_id, b],
    ]);
    const merged = mergeSessionSearchResults(loadedById, [a], [b], "业务线");
    expect(merged.map((s) => s.session_id).sort()).toEqual(
      [a.session_id, b.session_id].sort(),
    );
  });
});

describe("sessionMatchesLocalFields", () => {
  it("matches title and cwd", () => {
    const s = anchor("x", "Hello", { cwd: "/w/session-hub" });
    expect(sessionMatchesLocalFields(s, "session")).toBe(true);
    expect(sessionMatchesLocalFields(s, "missing")).toBe(false);
  });
});