import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  antigravityAdapter,
  discoverAntigravityFiles,
  parseAntigravityFile,
} from "./antigravity.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const fixture = join(repoRoot, "fixtures/antigravity/sample.jsonl");

describe("antigravity provider", () => {
  it("parses fixture transcript", async () => {
    const { session, turns, stats } = await parseAntigravityFile(fixture);
    expect(session.provider).toBe("antigravity");
    expect(session.userMessages).toBe(1);
    expect(session.aiMessages).toBe(1);
    expect(session.inputTokens).toBe(500);
    expect(session.cacheReadTokens).toBe(100);
    expect(stats.skippedLines).toBe(1);
    expect(turns.length).toBeGreaterThanOrEqual(2);
    const planner = turns.find((t) => t.toolCalls?.length);
    expect(planner?.toolCalls?.[0]?.name).toBe("read_file");
    expect(planner?.fileChanges?.length ?? 0).toBe(0);
    expect(session.title).toContain("widget API");
  });

  it("exports adapter metadata", () => {
    expect(antigravityAdapter.id).toBe("antigravity");
  });
});

describe("antigravity dry-run (local machine)", () => {
  it("parses discovered transcripts without throwing", async () => {
    const roots = [
      join(homedir(), ".gemini", "antigravity", "brain"),
      join(homedir(), ".gemini", "antigravity-cli", "brain"),
    ].filter((r) => existsSync(r));
    if (!roots.length) return;
    const files = await discoverAntigravityFiles(roots);
    const sample = files.slice(0, 20);
    for (const file of sample) {
      await parseAntigravityFile(file);
    }
    expect(sample.length).toBeGreaterThan(0);
  });
});