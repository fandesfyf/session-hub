import { describe, expect, it } from "vitest";

import {
  abbreviateHomePath,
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
  });

  it("uses last path segment for normal project dirs", () => {
    expect(projectFolderName("/home/dev/workspace/session-hub")).toBe(
      "session-hub",
    );
  });
});