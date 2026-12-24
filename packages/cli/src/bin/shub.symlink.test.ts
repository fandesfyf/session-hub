import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { execFileSync } from "node:child_process";

import { describe, expect, it } from "vitest";

const repoRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);

describe("shub symlink entry", () => {
  it("runs via symlink without MODULE_NOT_FOUND", () => {
    let linkDir = "";
    const binDir = path.join(repoRoot, "packages/cli/bin");
    const target = path.join(binDir, "shub");
    expect(fs.existsSync(target)).toBe(true);
    linkDir = fs.mkdtempSync(path.join(repoRoot, ".symlink-test-"));
    const linkPath = path.join(linkDir, "shub");
    fs.symlinkSync(target, linkPath);
    const out = execFileSync("bash", [linkPath, "--version"], {
      encoding: "utf8",
      env: { ...process.env },
    });
    expect(out.trim().length).toBeGreaterThan(0);
    expect(out).not.toContain("MODULE_NOT_FOUND");
    if (linkDir) {
      fs.rmSync(linkDir, { recursive: true, force: true });
    }
  });
});