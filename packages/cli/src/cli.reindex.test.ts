import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const scanMock = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    scanned: 3,
    indexed: 2,
    skipped: 1,
    errors: 0,
    durationMs: 42,
  }),
);

vi.mock("@session-hub/core", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@session-hub/core")>();
  return {
    ...mod,
    runIncrementalScan: scanMock,
  };
});

import { runCli } from "./cli.js";
import { closeSharedDb } from "./lib/db.js";

describe("cmdReindex", () => {
  let prevSkip: string | undefined;
  let stdout: string;

  beforeEach(() => {
    prevSkip = process.env.SESSION_HUB_SKIP_REFRESH;
    process.env.SESSION_HUB_SKIP_REFRESH = "1";
    scanMock.mockClear();
    stdout = "";
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      stdout += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    closeSharedDb();
    vi.restoreAllMocks();
    if (prevSkip === undefined) {
      delete process.env.SESSION_HUB_SKIP_REFRESH;
    } else {
      process.env.SESSION_HUB_SKIP_REFRESH = prevSkip;
    }
  });

  it("runs incremental scan even when SESSION_HUB_SKIP_REFRESH=1", async () => {
    const code = await runCli(["reindex", "--json"]);
    expect(code).toBe(0);
    expect(scanMock).toHaveBeenCalledTimes(1);

    const payload = JSON.parse(stdout.trim()) as { scanned_files: number };
    expect(payload.scanned_files).toBe(3);
  });
});