import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  claudeAdapter,
  decodeClaudeProjectDir,
  discoverClaudeFiles,
  parseClaudeFile,
} from "./claude.js";
import { homedir } from "node:os";
import { existsSync } from "node:fs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const fixture = join(repoRoot, "fixtures/claude/sample.jsonl");

describe("claude provider", () => {
  it("decodes project directory names", () => {
    expect(
      decodeClaudeProjectDir("-home-fandes-workspace-feishu-ci-agent-miaoda"),
    ).toBe("/home/fandes/workspace/feishu-ci-agent-miaoda");
  });

  it("parses fixture with dedupe, tokens, tools, and bad lines", async () => {
    const { session, turns, stats } = await parseClaudeFile(fixture);
    expect(session.provider).toBe("claude");
    expect(session.rawId).toBe("sample");
    expect(session.nativeResumeCommand).toBe("claude --resume sample");
    expect(session.cwd).toBe("/workspace/demo-app");
    expect(session.userMessages).toBe(1);
    expect(session.aiMessages).toBe(1);
    expect(session.inputTokens).toBe(120);
    expect(session.cacheReadTokens).toBe(10);
    expect(session.cacheCreationTokens).toBe(5);
    expect(stats.skippedLines).toBe(1);
    expect(stats.sidechainLines).toBe(1);
    expect(stats.metaOnlyLines).toBeGreaterThanOrEqual(3);
    expect(turns).toHaveLength(1);
    const tool = turns[0]?.toolCalls?.[0];
    expect(tool?.name).toBe("Edit");
    expect(turns[0]?.fileChanges?.[0]?.filePath).toBe("src/auth.ts");
  });

  it("exports adapter metadata", () => {
    expect(claudeAdapter.id).toBe("claude");
    expect(claudeAdapter.parserVersion).toBe("1");
  });
});

describe("claude dry-run (local machine)", () => {
  it("parses discovered files without throwing", async () => {
    const root = join(homedir(), ".claude", "projects");
    if (!existsSync(root)) return;
    const files = await discoverClaudeFiles([root]);
    const sample = files.slice(0, 20);
    let parsed = 0;
    let skipped = 0;
    for (const file of sample) {
      const result = await parseClaudeFile(file);
      parsed++;
      skipped += result.stats.skippedLines;
    }
    expect(parsed).toBeGreaterThan(0);
    expect(skipped).toBeGreaterThanOrEqual(0);
  });
});