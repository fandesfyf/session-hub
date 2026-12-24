import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defaultDataDir, resolveDataDir, resolveDbPath } from "./paths.js";

describe("resolveDbPath", () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
  });

  it("prefers explicit path", () => {
    expect(resolveDbPath("/custom/db.sqlite")).toBe("/custom/db.sqlite");
  });

  it("uses SESSION_HUB_DB_PATH and SESSION_HUB_DATA_DIR", () => {
    process.env.SESSION_HUB_DB_PATH = "/env/db.sqlite";
    expect(resolveDbPath()).toBe("/env/db.sqlite");
    delete process.env.SESSION_HUB_DB_PATH;
    process.env.SESSION_HUB_DATA_DIR = "/data/hub";
    expect(resolveDbPath()).toBe(path.join("/data/hub", "index.db"));
  });

  it("defaultDataDir is under .local/share/session-hub", () => {
    expect(defaultDataDir()).toMatch(/\.local[/\\]share[/\\]session-hub$/);
  });

  it("resolveDataDir honors SESSION_HUB_DATA_DIR", () => {
    process.env.SESSION_HUB_DATA_DIR = "/custom/hub";
    expect(resolveDataDir()).toBe("/custom/hub");
  });
});