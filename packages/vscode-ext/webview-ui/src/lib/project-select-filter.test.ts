import { describe, expect, it } from "vitest";

import {
  filterProjectSelectItems,
  type ProjectSelectItem,
} from "./project-select-filter.js";

const sample: ProjectSelectItem[] = [
  { key: "session-hub", path: "/home/dev/workspace/session-hub", count: 12 },
  { key: "core", path: "/home/dev/workspace/leju-robot-core", count: 3 },
  { key: "~", path: "/home/dev", count: 80 },
];

describe("filterProjectSelectItems", () => {
  it("returns all rows for empty query", () => {
    expect(filterProjectSelectItems(sample, "")).toHaveLength(3);
    expect(filterProjectSelectItems(sample, "   ")).toHaveLength(3);
  });

  it("matches folder name case-insensitively", () => {
    const hits = filterProjectSelectItems(sample, "SESSION-HUB");
    expect(hits).toHaveLength(1);
    expect(hits[0]?.key).toBe("session-hub");
  });

  it("matches full and shortened path", () => {
    expect(filterProjectSelectItems(sample, "/home/dev/workspace")).toHaveLength(2);
    expect(filterProjectSelectItems(sample, "~/workspace/leju")).toHaveLength(1);
    expect(filterProjectSelectItems(sample, "leju-robot-core")[0]?.key).toBe("core");
  });

  it("returns empty when nothing matches", () => {
    expect(filterProjectSelectItems(sample, "zzzz-not-found")).toHaveLength(0);
  });
});