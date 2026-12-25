import fs, { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { streamJsonlFile } from "./base.js";
import { SessionHubDatabase } from "../db/index.js";
import { runIncrementalScan } from "../indexer.js";
import {
  CODEX_PARSER_VERSION,
  buildCodexResumeCommand,
  codexProvider,
  tokenUsageFromInfo,
} from "./codex.js";
import {
  CURSOR_PARSER_VERSION,
  buildCursorResumeCommand,
  cursorProvider,
  extractCursorTranscriptStartTime,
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
const codexLastOnlyFixture = join(
  repoRoot,
  "fixtures/codex/last-token-usage-only.jsonl",
);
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

  it("prefers <timestamp> in transcript over file stat when metadata is missing", async () => {
    const id = `sh-start-tag-${Date.now()}`;
    const dir = join(tmpdir(), "sh-cursor-fixture", id);
    fs.mkdirSync(dir, { recursive: true });
    const file = join(dir, `${id}.jsonl`);
    const body =
      "<timestamp>Thursday, Dec 24, 2026, 6:40 PM (UTC+8)</timestamp>\\n<user_query>hello</user_query>";
    fs.writeFileSync(
      file,
      JSON.stringify({
        role: "user",
        message: { role: "user", content: body },
      }) + "\n",
    );
    const { session } = await cursorProvider.parseFile(file);
    expect(session.parserVersion).toBe(CURSOR_PARSER_VERSION);
    expect(session.startTime).toBe("2026-12-24T10:40:00.000Z");
    expect(extractCursorTranscriptStartTime(body)?.startsWith("2026-12-24")).toBe(
      true,
    );
    fs.rmSync(join(tmpdir(), "sh-cursor-fixture"), {
      recursive: true,
      force: true,
    });
  });

  it("fills startTime from transcript file stat when metadata and body time missing", async () => {
    const id = `sh-start-fallback-${Date.now()}`;
    const dir = join(tmpdir(), "sh-cursor-fixture", id);
    fs.mkdirSync(dir, { recursive: true });
    const file = join(dir, `${id}.jsonl`);
    fs.writeFileSync(
      file,
      '{"role":"user","message":{"role":"user","content":"time fallback"}}\n',
    );
    const st = fs.statSync(file);
    const { session } = await cursorProvider.parseFile(file);
    const expectedMs = st.birthtimeMs > 0 ? st.birthtimeMs : st.mtimeMs;
    expect(session.startTime).toBe(new Date(expectedMs).toISOString());
    fs.rmSync(join(tmpdir(), "sh-cursor-fixture"), {
      recursive: true,
      force: true,
    });
  });
});

describe("tokenUsageFromInfo", () => {
  it("falls back to last_token_usage.total_tokens when total breakdown is zero", () => {
    const usage = tokenUsageFromInfo({
      total_token_usage: {
        input_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
      },
      last_token_usage: {
        input_tokens: 0,
        output_tokens: 0,
        total_tokens: 8398,
      },
    });
    expect(usage.output).toBe(8398);
    expect(usage.input).toBe(0);
  });

  it("sums per-turn last_token_usage snapshots into session totals", async () => {
    const { session } = await codexProvider.parseFile(codexLastOnlyFixture);
    expect(session.outputTokens).toBe(1500);
    expect(session.inputTokens).toBe(0);
    expect(session.totalCost).toBeDefined();
    expect(session.totalCost).toBeGreaterThan(0);
  });

  it("indexes codex tokens into getUsageStats via runIncrementalScan", async () => {
    const db = new SessionHubDatabase({ memory: true });
    await runIncrementalScan(db, {
      full: true,
      providers: ["codex"],
      roots: { codex: [join(repoRoot, "fixtures/codex")] },
    });
    const row = db.getUsageStats().find((r) => r.provider === "codex");
    expect(row?.inputTokens).toBeGreaterThan(0);
    expect(row?.outputTokens).toBeGreaterThan(0);
    expect(row?.totalCost).toBeGreaterThan(0);
    db.close();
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

    const codexTokenSamples: {
      file: string;
      input: number;
      output: number;
      cacheRead: number;
    }[] = [];

    if (existsSync(codexRoot)) {
      const files = (await codexProvider.discoverFiles([codexRoot])).slice(
        -200,
      );
      for (const fp of files) {
        try {
          const r = await codexProvider.parseFile(fp);
          report.codex.sampled += 1;
          report.codex.skippedLines += r.stats.skippedLines;
          if (
            r.session.outputTokens > 0 ||
            r.session.inputTokens > 0 ||
            r.session.cacheReadTokens > 0
          ) {
            codexTokenSamples.push({
              file: fp.split("/").slice(-1)[0] ?? fp,
              input: r.session.inputTokens,
              output: r.session.outputTokens,
              cacheRead: r.session.cacheReadTokens,
            });
          }
        } catch {
          report.codex.errors += 1;
        }
      }
    }

    console.info(
      "[codex-token-dry-run]",
      JSON.stringify({ report, codexTokenSamples: codexTokenSamples.slice(0, 10) }),
    );
    expect(report.cursor.errors).toBe(0);
    expect(report.codex.errors).toBe(0);
  }, 120_000);
});