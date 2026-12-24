import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SessionHubDatabase } from "./db/index.js";
import { runIncrementalScan } from "./indexer.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("runIncrementalScan", () => {
  it("indexes fixture trees incrementally", async () => {
    const db = new SessionHubDatabase({ memory: true });
    const roots = {
      cursor: [join(repoRoot, "fixtures/cursor")],
      codex: [join(repoRoot, "fixtures/codex")],
      claude: [join(repoRoot, "fixtures/claude")],
      antigravity: [join(repoRoot, "fixtures/antigravity")],
    };

    const first = await runIncrementalScan(db, { full: true, roots });
    expect(first.indexed).toBeGreaterThan(0);
    expect(first.errors).toBe(0);

    const second = await runIncrementalScan(db, { roots });
    expect(second.skipped).toBeGreaterThanOrEqual(first.indexed);
    expect(second.indexed).toBe(0);

    const session = db.getSessionById(
      "codex:a1111111-1111-4111-8111-111111111111",
    );
    expect(session?.provider).toBe("codex");
    expect(session?.inputTokens).toBeGreaterThan(0);

    const usage = db.getUsageStats().find((r) => r.provider === "codex");
    expect(usage?.outputTokens).toBeGreaterThan(0);

    db.close();
  });

  it("does not re-index sessions deleted via meta tombstone", async () => {
    const db = new SessionHubDatabase({ memory: true });
    const codexDir = join(repoRoot, "fixtures/codex");
  await runIncrementalScan(db, { full: true, roots: { codex: [codexDir] }, providers: ["codex"] });
    const sessionId = "codex:a1111111-1111-4111-8111-111111111111";
    expect(db.getSessionById(sessionId)).toBeDefined();
    db.deleteSession(sessionId);
    const again = await runIncrementalScan(db, {
      full: true,
      roots: { codex: [codexDir] },
      providers: ["codex"],
    });
    expect(db.getSessionById(sessionId)).toBeUndefined();
    expect(again.skipped).toBeGreaterThan(0);
    db.close();
  });

  it("pauses cleanly on shouldPause and resumes without marking missing sources", async () => {
    const db = new SessionHubDatabase({ memory: true });
    const roots = {
      cursor: [join(repoRoot, "fixtures/cursor")],
      codex: [join(repoRoot, "fixtures/codex")],
    };

    let calls = 0;
    const partial = await runIncrementalScan(db, {
      roots,
      shouldPause: () => ++calls >= 2,
    });
    expect(partial.paused).toBe(true);
    expect(partial.nextCursor).toBeDefined();

    const resumed = await runIncrementalScan(db, {
      roots,
      resumeCursor: partial.nextCursor,
    });
    expect(resumed.paused).toBeUndefined();
    expect(resumed.scanned).toBeGreaterThanOrEqual(partial.scanned);
    db.close();
  });
});