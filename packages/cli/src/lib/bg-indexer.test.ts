import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SessionHubDatabase } from "@session-hub/core";

import { BackgroundIndexer } from "./bg-indexer.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

describe("BackgroundIndexer", () => {
  it("pauses on high load and resumes incrementally when idle", async () => {
    const db = new SessionHubDatabase({ memory: true });
    let load = 1.5; // Above default 0.75 threshold
    const indexer = new BackgroundIndexer(db, {
      enabled: true,
      maxLoadRatio: 0.75,
      getLoadRatio: () => load,
      roots: {
        cursor: [join(repoRoot, "fixtures/cursor")],
        codex: [join(repoRoot, "fixtures/codex")],
      },
    });

    const pausedRun = await indexer.runOnce();
    expect(pausedRun).toBeNull();
    expect(indexer.getStatus().state).toBe("paused");
    expect(indexer.getStatus().pause_reason).toBe("high_load");

    // Load drops below resume hysteresis (0.75 * 0.85 = 0.6375)
    load = 0.2;
    const firstComplete = await indexer.runOnce();
    expect(firstComplete?.indexed).toBeGreaterThan(0);
    expect(indexer.getStatus().state).toBe("idle");
    expect(indexer.getStatus().last_completed_at).toBeDefined();

    // Next incremental pass skips all unchanged files
    const secondComplete = await indexer.runOnce();
    expect(secondComplete?.indexed).toBe(0);
    expect(secondComplete?.skipped).toBeGreaterThanOrEqual(firstComplete!.indexed);

    await indexer.stop();
    db.close();
  });

  it("resets cleanly on manual reindex preemption", async () => {
    const db = new SessionHubDatabase({ memory: true });
    const indexer = new BackgroundIndexer(db, {
      enabled: true,
      getLoadRatio: () => 0.1,
      roots: {
        cursor: [join(repoRoot, "fixtures/cursor")],
      },
    });

    await indexer.preemptForManual();
    expect(await indexer.runOnce()).toBeNull();

    indexer.resumeAfterManual();
    expect(indexer.getStatus().state).toBe("idle");
    expect(indexer.getStatus().pause_reason).toBeUndefined();

    await indexer.stop();
    db.close();
  });
});
