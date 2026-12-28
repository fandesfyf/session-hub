import { describe, expect, it } from "vitest";

import {
  abbreviateHomePath,
  groupSessions,
  isHomeDirectoryPath,
  projectFolderName,
  projectKey,
} from "./sessions-grouping.js";
import type { SessionAnchor } from "../types.js";

describe("sessions-grouping paths", () => {
  it("treats homedir as ~ for group key and folder name", () => {
    const home = "/home/dev";
    expect(isHomeDirectoryPath(home)).toBe(true);
    expect(projectFolderName(home)).toBe("~");
    const anchor = {
      session_id: "antigravity:x",
      provider: "antigravity",
      title: "t",
      last_modified: "2026-01-01T00:00:00Z",
      cwd: home,
    } satisfies SessionAnchor;
    expect(projectKey(anchor)).toBe("~");
  });

  it("abbreviates paths under home with ~", () => {
    expect(abbreviateHomePath("/home/dev/workspace/session-hub")).toBe(
      "~/workspace/session-hub",
    );
    expect(abbreviateHomePath("/home/dev", "/home/dev")).toBe("~");
    expect(abbreviateHomePath("C:\\Users\\alice\\workspace\\app")).toBe(
      "~/workspace/app",
    );
  });

  it("uses last path segment for normal project dirs", () => {
    expect(projectFolderName("/home/dev/workspace/session-hub")).toBe(
      "session-hub",
    );
  });
});

describe("groupSessions", () => {
  const mk = (
    id: string,
    provider: SessionAnchor["provider"],
    cwd: string,
    model?: string,
  ): SessionAnchor => ({
    session_id: `${provider}:${id}` as SessionAnchor["session_id"],
    provider,
    title: id,
    last_modified: "2026-01-02T00:00:00Z",
    cwd,
    ...(model ? { model } : {}),
  });

  it("none returns a single sorted list", () => {
    const sessions = [
      mk("a", "cursor", "/p1", "m1"),
      mk("b", "codex", "/p2"),
    ];
    const groups = groupSessions(sessions, "none", "date-desc");
    expect(groups).toHaveLength(1);
    expect(groups[0]?.groupBy).toBe("none");
    expect(groups[0]?.sessions).toHaveLength(2);
  });

  it("project groups by cwd folder key", () => {
    const sessions = [mk("a", "cursor", "/home/u/ws"), mk("b", "codex", "/home/u/ws")];
    const groups = groupSessions(sessions, "project", "date-desc");
    expect(groups).toHaveLength(1);
    expect(groups[0]?.groupBy).toBe("project");
    expect(groups[0]?.sessions).toHaveLength(2);
  });

  it("provider splits by tool", () => {
    const sessions = [mk("a", "cursor", "/p"), mk("b", "codex", "/p")];
    const groups = groupSessions(sessions, "provider", "date-desc");
    expect(groups.map((g) => g.provider)).toEqual(["cursor", "codex"]);
  });

  it("model buckets missing model as unknown key", () => {
    const sessions = [mk("a", "cursor", "/p", "gpt"), mk("b", "cursor", "/p")];
    const groups = groupSessions(sessions, "model", "date-desc");
    expect(groups).toHaveLength(2);
    const unknown = groups.find((g) => g.modelLabel === undefined);
    expect(unknown?.sessions).toHaveLength(1);
  });
});