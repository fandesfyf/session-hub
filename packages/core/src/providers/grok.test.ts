import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  decodeGrokEncodedCwd,
  discoverGrokFiles,
  grokAdapter,
  parseGrokFile,
} from "./grok.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const fixture = join(repoRoot, "fixtures/grok/sample.jsonl");

describe("grok provider", () => {
  it("decodes encoded cwd paths", () => {
    expect(decodeGrokEncodedCwd("%2Fworkspace%2Fdemo")).toBe("/workspace/demo");
  });

  it("parses fixture and filters synthetic_reason", async () => {
    const { session, turns, stats } = await parseGrokFile(fixture);
    expect(session.provider).toBe("grok");
    expect(stats.syntheticFiltered).toBe(1);
    expect(stats.skippedLines).toBe(1);
    expect(session.userMessages).toBe(1);
    expect(session.aiMessages).toBe(1);
    expect(turns.some((t) => t.user?.role === "system")).toBe(true);
    expect(turns.find((t) => t.assistant)?.toolCalls?.[0]?.name).toBe("read");
    expect(session.title).toContain("encode cwd");
  });

  it("exports adapter metadata", () => {
    expect(grokAdapter.id).toBe("grok");
  });
});

describe("grok dry-run (local machine)", () => {
  it("parses discovered chat histories without throwing", async () => {
    const root = join(homedir(), ".grok", "sessions");
    if (!existsSync(root)) return;
    const files = await discoverGrokFiles([root]);
    for (const file of files) {
      const { session } = await parseGrokFile(file);
      expect(session.projectPath?.startsWith("/")).toBe(true);
    }
    expect(files.length).toBeGreaterThan(0);
  });
});