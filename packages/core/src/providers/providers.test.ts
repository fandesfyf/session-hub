import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { streamJsonlFile } from "./base.js";
import {
  CODEX_PARSER_VERSION,
  buildCodexResumeCommand,
  codexProvider,
} from "./codex.js";
import {
  CURSOR_PARSER_VERSION,
  buildCursorResumeCommand,
  cursorProvider,
} from "./cursor.js";

const repoRoot = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../../..",
);

const cursorFixture = join(
  repoRoot,
  "fixtures/cursor/agent-transcripts/demo-sess-0001/demo-sess-0001.jsonl",
);
const cursorBroken = join(
  repoRoot,
  "fixtures/cursor/agent-transcripts/demo-sess-0001/broken-lines.jsonl",
);
const codexFixture = join(repoRoot, "fixtures/codex/minimal-session.jsonl");
const codexBroken = join(repoRoot, "fixtures/codex/broken-lines.jsonl");

describe("streamJsonlFile", () => {
  it("streams lines and skips malformed JSON", async () => {
    const seen: unknown[] = [];
    const stats = await streamJsonlFile(cursorBroken, (value) => {
      seen.push(value);
    });
    expect(stats.skippedLines).toBe(1);
    expect(stats.lineCount).toBe(4);
    expect(seen.length).toBe(3);
  });
});

describe("cursorProvider", () => {
  it("parses turns, tools, file changes, and resume hint", async () => {
    const { session, turns, stats } = await cursorProvider.parseFile(cursorFixture);
    expect(stats.skippedLines).toBe(0);
    expect(session.provider).toBe("cursor");
    expect(session.parserVersion).toBe(CURSOR_PARSER_VERSION);
    expect(session.title).toContain("widget spinner");
    expect(session.userMessages).toBe(2);
    expect(session.aiMessages).toBe(4);
    expect(turns).toHaveLength(2);
    expect(turns[0]?.toolCalls?.some((t) => t.name === "Write")).toBe(true);
    expect(turns[0]?.fileChanges?.[0]?.filePath).toContain("widget.ts");
    expect(buildCursorResumeCommand(session.rawId)).toContain(session.rawId);
    expect(session.nativeResumeCommand).toContain(session.rawId);
  });

  it("discovers jsonl under a custom root", async () => {
    const root = join(repoRoot, "fixtures/cursor");
    const files = await cursorProvider.discoverFiles([root]);
    expect(files.some((f) => f.endsWith("demo-sess-0001.jsonl"))).toBe(true);
  });
});

describe("codexProvider", () => {
  it("parses meta, tokens, rate_limits, tools, and resume command", async () => {
    const { session, turns, stats, rateLimitsJson, quotaSnapshot } =
      await codexProvider.parseFile(codexFixture);
    expect(stats.skippedLines).toBe(0);
    expect(session.provider).toBe("codex");
    expect(session.parserVersion).toBe(CODEX_PARSER_VERSION);
    expect(session.rawId).toBe("a1111111-1111-4111-8111-111111111111");
    expect(session.cwd).toBe("/workspace/demo-app");
    expect(session.gitBranches).toEqual(["main"]);
    expect(session.modelsUsed).toContain("demo-model");
    expect(session.inputTokens).toBe(1200);
    expect(session.outputTokens).toBe(340);
    expect(session.cacheReadTokens).toBe(800);
    expect(session.cacheCreationTokens).toBe(50);
    expect(rateLimitsJson).toContain("used_percent");
    expect(quotaSnapshot?.provider).toBe("codex");
    expect(turns).toHaveLength(1);
    expect(turns[0]?.toolCalls?.[0]?.name).toBe("apply_patch");
    expect(turns[0]?.fileChanges?.[0]?.filePath).toBe("src/cache.ts");
    expect(buildCodexResumeCommand(session.rawId)).toBe(
      `codex resume ${session.rawId}`,
    );
  });

  it("skips broken lines in codex fixtures", async () => {
    const { stats } = await codexProvider.parseFile(codexBroken);
    expect(stats.skippedLines).toBe(1);
  });
});

describe("local dry-run (read-only)", () => {
  it("samples real cursor and codex jsonl without throwing", async () => {
    const cursorRoot = join(homedir(), ".cursor", "projects");
    const codexRoot = join(homedir(), ".codex", "sessions");
    const report = {
      cursor: { sampled: 0, errors: 0, skippedLines: 0 },
      codex: { sampled: 0, errors: 0, skippedLines: 0 },
    };

    if (existsSync(cursorRoot)) {
      const files = (await cursorProvider.discoverFiles([cursorRoot])).slice(
        0,
        15,
      );
      for (const fp of files) {
        try {
          const r = await cursorProvider.parseFile(fp);
          report.cursor.sampled += 1;
          report.cursor.skippedLines += r.stats.skippedLines;
        } catch {
          report.cursor.errors += 1;
        }
      }
    }

    if (existsSync(codexRoot)) {
      const files = (await codexProvider.discoverFiles([codexRoot])).slice(
        0,
        15,
      );
      for (const fp of files) {
        try {
          const r = await codexProvider.parseFile(fp);
          report.codex.sampled += 1;
          report.codex.skippedLines += r.stats.skippedLines;
        } catch {
          report.codex.errors += 1;
        }
      }
    }

    console.info("[T1-B dry-run]", JSON.stringify(report));
    expect(report.cursor.errors).toBe(0);
    expect(report.codex.errors).toBe(0);
  }, 120_000);
});