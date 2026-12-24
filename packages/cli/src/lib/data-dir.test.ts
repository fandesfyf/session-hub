import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resolveDataDir } from "@session-hub/core";

describe("CLI data dir resolution", () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
    vi.restoreAllMocks();
  });

  it("resolveDataDir follows SESSION_HUB_DATA_DIR for archive paths", () => {
    const hub = fs.mkdtempSync(path.join(os.tmpdir(), "shub-hub-"));
    process.env.SESSION_HUB_DATA_DIR = hub;
    const archivesDir = path.join(resolveDataDir(), "archives");
    fs.mkdirSync(archivesDir, { recursive: true });
    expect(fs.existsSync(archivesDir)).toBe(true);
    expect(archivesDir.startsWith(hub)).toBe(true);
  });
});