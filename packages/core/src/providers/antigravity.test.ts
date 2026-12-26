import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { homedir, tmpdir } from "node:os";
import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
  ANTIGRAVITY_PARSER_VERSION,
  antigravityAdapter,
  antigravityProvider,
  buildAntigravityResumeCommand,
  discoverAntigravityFiles,
  parseAntigravityFile,
  pickAntigravityWorkspace,
  collectAntigravityWorkspaceHints,
} from "./antigravity.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const fixture = join(repoRoot, "fixtures/antigravity/sample.jsonl");

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("antigravity provider", () => {
  it("parses fixture transcript", async () => {
    const { session, turns, stats } = await parseAntigravityFile(fixture);
    expect(session.provider).toBe("antigravity");
    expect(session.cwd).toBeTruthy();
    expect(session.userMessages).toBe(1);
    expect(session.aiMessages).toBe(1);
    expect(session.inputTokens).toBe(500);
    expect(session.cacheReadTokens).toBe(100);
    expect(stats.skippedLines).toBe(1);
    expect(turns.length).toBe(1);
    expect(turns[0]?.timestamp).toBe("2026-02-01T10:00:05Z");
    const planner = turns.find((t) => t.toolCalls?.length);
    expect(planner?.toolCalls?.[0]?.name).toBe("read_file");
    expect(planner?.toolCalls?.[0]?.outputJson).toBeTruthy();
    expect(planner?.fileChanges?.length ?? 0).toBe(0);
    expect(session.title).toContain("widget API");
  });

  it("exports adapter metadata", () => {
    expect(antigravityAdapter.id).toBe("antigravity");
    expect(antigravityAdapter.parserVersion).toBe(ANTIGRAVITY_PARSER_VERSION);
    expect(ANTIGRAVITY_PARSER_VERSION).toBe("1.1.6");
  });

  it("closes planner thinking blocks so body text does not leak", async () => {
    const brainRoot = join(
      fs.mkdtempSync(join(tmpdir(), "shub-agy-think-")),
      "brain",
      "think-close",
    );
    tempDirs.push(dirname(dirname(brainRoot)));
    const file = join(
      brainRoot,
      ".system_generated",
      "logs",
      "transcript_full.jsonl",
    );
    fs.mkdirSync(dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      [
        {
          type: "USER_INPUT",
          created_at: "2026-01-01T00:00:00Z",
          content: "go",
        },
        {
          type: "PLANNER_RESPONSE",
          created_at: "2026-01-01T00:00:01Z",
          model: "gemini-demo",
          input_tokens: 1,
          output_tokens: 1,
          thinking: "internal plan",
          content: "### Answer\nvisible",
        },
      ]
        .map((r) => JSON.stringify(r))
        .join("\n"),
    );
    const { turns } = await parseAntigravityFile(file);
    const assistant = turns.find((t) => t.assistant?.text)?.assistant?.text ?? "";
    expect(assistant).toContain("[thinking]\ninternal plan\n[/thinking]");
    expect(assistant).toContain("### Answer");
    expect(assistant.indexOf("[/thinking]")).toBeLessThan(
      assistant.indexOf("### Answer"),
    );
  });

  it("builds agy resume command from raw brain id", () => {
    expect(buildAntigravityResumeCommand("sess-1")).toBe("agy --resume sess-1");
    expect(antigravityProvider.buildResumeCommand({ rawId: "sess-1", provider: "antigravity" })).toBe(
      "agy --resume sess-1",
    );
  });

  it("dedupes replayed USER_INPUT with identical pending text", async () => {
    const brainRoot = join(
      fs.mkdtempSync(join(tmpdir(), "shub-agy-dedupe-")),
      "brain",
      "dedupe-test",
    );
    tempDirs.push(dirname(dirname(brainRoot)));
    const file = join(
      brainRoot,
      ".system_generated",
      "logs",
      "transcript_full.jsonl",
    );
    fs.mkdirSync(dirname(file), { recursive: true });
    const userMsg = "帮我先写一份飞书需求文档吧";
    const records = [
      { type: "USER_INPUT", created_at: "2026-01-01T00:00:00Z", content: userMsg },
      { type: "USER_INPUT", created_at: "2026-01-01T00:00:01Z", content: userMsg },
      { type: "USER_INPUT", created_at: "2026-01-01T00:00:02Z", content: userMsg },
      { type: "USER_INPUT", created_at: "2026-01-01T00:00:03Z", content: userMsg },
      { type: "USER_INPUT", created_at: "2026-01-01T00:00:04Z", content: userMsg },
      {
        type: "PLANNER_RESPONSE",
        created_at: "2026-01-01T00:00:05Z",
        model: "gemini-demo",
        input_tokens: 100,
        output_tokens: 10,
        thinking: "Planning.",
      },
    ];
    fs.writeFileSync(file, records.map((r) => JSON.stringify(r)).join("\n"));
    const { session, turns } = await parseAntigravityFile(file);
    expect(session.userMessages).toBe(1);
    expect(turns.filter((t) => t.user?.text === userMsg)).toHaveLength(1);
  });

  it("does not flush pending user into a bubble before injected SYSTEM_MESSAGE", async () => {
    const brainRoot = join(
      fs.mkdtempSync(join(tmpdir(), "shub-agy-sys-")),
      "brain",
      "sys-skip",
    );
    tempDirs.push(dirname(dirname(brainRoot)));
    const file = join(
      brainRoot,
      ".system_generated",
      "logs",
      "transcript_full.jsonl",
    );
    fs.mkdirSync(dirname(file), { recursive: true });
    const userMsg = "same prompt";
    fs.writeFileSync(
      file,
      [
        { type: "USER_INPUT", created_at: "2026-01-01T00:00:00Z", content: userMsg },
        {
          type: "SYSTEM_MESSAGE",
          created_at: "2026-01-01T00:00:01Z",
          content: "retry context",
        },
        { type: "USER_INPUT", created_at: "2026-01-01T00:00:02Z", content: userMsg },
        {
          type: "PLANNER_RESPONSE",
          created_at: "2026-01-01T00:00:03Z",
          model: "gemini-demo",
          input_tokens: 1,
          output_tokens: 1,
        },
      ]
        .map((r) => JSON.stringify(r))
        .join("\n"),
    );
    const { turns } = await parseAntigravityFile(file);
    expect(turns.filter((t) => t.user?.text === userMsg)).toHaveLength(1);
  });

  it("accumulates totalCost per planner turn model", async () => {
    const brainRoot = join(
      fs.mkdtempSync(join(tmpdir(), "shub-agy-brain-")),
      "brain",
      "sess-cost-test",
    );
    tempDirs.push(dirname(dirname(brainRoot)));
    const file = join(
      brainRoot,
      ".system_generated",
      "logs",
      "transcript_full.jsonl",
    );
    fs.mkdirSync(dirname(file), { recursive: true });
    const records = [
      {
        type: "USER_INPUT",
        created_at: "2026-01-01T00:00:00Z",
        content: "cost check",
      },
      {
        type: "PLANNER_RESPONSE",
        created_at: "2026-01-01T00:00:01Z",
        model: "gemini-3.8-flash-high",
        input_tokens: 1_000_000,
        output_tokens: 0,
      },
      {
        type: "PLANNER_RESPONSE",
        created_at: "2026-01-01T00:00:02Z",
        model: "gemini-4-neon-medium",
        input_tokens: 1_000_000,
        output_tokens: 0,
      },
    ];
    fs.writeFileSync(file, records.map((r) => JSON.stringify(r)).join("\n"));
    const { session } = await parseAntigravityFile(file);
    expect(session.totalCost).toBe(1.4);
  });

  it("falls back to homedir when transcript has no workspace hints", async () => {
    const brainRoot = join(
      fs.mkdtempSync(join(tmpdir(), "shub-agy-home-")),
      "brain",
      "home-fallback",
    );
    tempDirs.push(dirname(dirname(brainRoot)));
    const file = join(
      brainRoot,
      ".system_generated",
      "logs",
      "transcript_full.jsonl",
    );
    fs.mkdirSync(dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        created_at: "2026-01-01T00:00:00Z",
        model: "gemini-demo",
        input_tokens: 1,
        output_tokens: 1,
        content: "ok",
      }),
    );
    const { session } = await parseAntigravityFile(file);
    expect(session.cwd).toBe(homedir());
    expect(session.projectPath).toBe(homedir());
  });

  it("votes workspace from tool cwd and absolute file paths", () => {
    const votes = new Map<string, number>();
    const vote = (dir: string) => {
      votes.set(dir, (votes.get(dir) ?? 0) + 1);
    };
    collectAntigravityWorkspaceHints(
      [
        {
          name: "read_file",
          args: {
            Path: "/home/dev/workspace/session-hub/README.md",
          },
        },
        {
          name: "mcp_search",
          args: { cwd: "/home/dev/workspace/session-hub" },
        },
      ],
      vote,
    );
    expect(pickAntigravityWorkspace(votes, "/fallback")).toBe(
      "/home/dev/workspace/session-hub",
    );
    expect(pickAntigravityWorkspace(new Map(), homedir())).toBe(homedir());
  });

  it("does not add cache_read_tokens into offline USD (input/output only)", async () => {
    const brainRoot = join(
      fs.mkdtempSync(join(tmpdir(), "shub-agy-cache-")),
      "brain",
      "cache-cost-test",
    );
    tempDirs.push(dirname(dirname(brainRoot)));
    const file = join(
      brainRoot,
      ".system_generated",
      "logs",
      "transcript_full.jsonl",
    );
    fs.mkdirSync(dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        created_at: "2026-01-01T00:00:00Z",
        model: "gemini-4-hydrogen-medium",
        input_tokens: 1_000_000,
        cache_read_tokens: 10_000_000,
        output_tokens: 0,
      }),
    );
    const { session } = await parseAntigravityFile(file);
    expect(session.cacheReadTokens).toBe(10_000_000);
    expect(session.totalCost).toBe(1.25);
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
    if (files.length === 0) return;
    const sample = files.slice(0, 20);
    for (const file of sample) {
      await parseAntigravityFile(file);
    }
    expect(sample.length).toBeGreaterThan(0);
  });
});