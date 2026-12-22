import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { matchesFileQuery, normalizeFilePath, toPosixPath } from "./paths.js";

describe("paths", () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const d of tmpDirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
    tmpDirs.length = 0;
  });

  it("expands ~ and resolves relative paths with POSIX separators", () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "shub-path-"));
    tmpDirs.push(cwd);
    const rel = normalizeFilePath("./foo/bar.ts", cwd);
    expect(rel).toBe(toPosixPath(path.resolve(cwd, "foo/bar.ts")));
    const home = normalizeFilePath("~/session-hub-test-file");
    expect(home.startsWith(toPosixPath(os.homedir()))).toBe(true);
  });

  it("uses realpath when file exists", () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "shub-path-"));
    tmpDirs.push(cwd);
    const sub = path.join(cwd, "sub");
    fs.mkdirSync(sub);
    const file = path.join(sub, "a.txt");
    fs.writeFileSync(file, "x");
    const norm = normalizeFilePath(path.join(sub, "a.txt"));
    expect(fs.existsSync(norm)).toBe(true);
  });

  it("matches absolute, relative, and filename queries case-insensitively", () => {
    const p = "/tmp/Project/src/App.tsx";
    expect(matchesFileQuery(p, "app.tsx")).toBe(true);
    expect(matchesFileQuery(p, "src/app")).toBe(true);
    expect(matchesFileQuery(p, "PROJECT")).toBe(true);
    expect(matchesFileQuery(p, "missing")).toBe(false);
  });
});