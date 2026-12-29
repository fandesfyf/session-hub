import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  McpToolInputSchemas,
  runIncrementalScan,
  SessionHubDatabase,
  type SessionId,
} from "@session-hub/core";

import { ToolInputError } from "./errors.js";
import type { McpToolHost } from "./host.js";
import { FRESH_SESSION_SKIP_SECONDS } from "./session-resolve.js";
import { executeMcpTool } from "./tools.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function fixtureRoots() {
  return {
    cursor: [join(repoRoot, "fixtures/cursor")],
    codex: [join(repoRoot, "fixtures/codex")],
    claude: [join(repoRoot, "fixtures/claude")],
    antigravity: [join(repoRoot, "fixtures/antigravity")],
    grok: [join(repoRoot, "fixtures/grok")],
  };
}

async function indexFixtures(db: SessionHubDatabase): Promise<void> {
  await runIncrementalScan(db, { full: true, roots: fixtureRoots() });
}

describe("MCP tools integration", () => {
  let db: SessionHubDatabase;
  let host: McpToolHost;

  beforeEach(async () => {
    db = new SessionHubDatabase({ memory: true });
    host = {
      db,
      autoRefresh: false,
      scanOptions: { roots: fixtureRoots() },
    };
    await indexFixtures(db);
  });

  afterEach(() => {
    db.close();
  });

  const codexId = "codex:a1111111-1111-4111-8111-111111111111" as SessionId;

  it("list_recent_sessions returns anchors and index_freshness", async () => {
    const out = await executeMcpTool(host, "list_recent_sessions", { limit: 5 });
    const parsed = McpToolInputSchemas.list_recent_sessions.parse({ limit: 5 });
    expect(parsed.limit).toBe(5);
    const result = out as { sessions: unknown[]; index_freshness: { possibly_stale: boolean } };
    expect(result.sessions.length).toBeGreaterThan(0);
    expect(result.index_freshness).toHaveProperty("disk_latest_mtime_ms");
  });

  it("resolves namespaced, bare+tool, and title session_id", async () => {
    const ctx = await executeMcpTool(host, "get_context", {
      session_id: codexId,
      turn_count: 1,
    });
    expect((ctx as { session_id: string }).session_id).toBe(codexId);

    const bare = await executeMcpTool(host, "get_context", {
      session_id: "a1111111-1111-4111-8111-111111111111",
      tool: "codex",
      turn_count: 1,
    });
    expect((bare as { session_id: string }).session_id).toBe(codexId);
  });

  it("returns candidates on ambiguous bare id", async () => {
    const other = {
      sessionId: "cursor:amb-bare" as SessionId,
      provider: "cursor" as const,
      rawId: "shared-bare",
      title: "Amb",
      lastModified: "2020-01-01T00:00:00.000Z",
      filePath: "/tmp/amb.jsonl",
      fileSize: 1,
      fileMtimeMs: 1,
      parserVersion: "v",
      sourceMissing: false,
      userMessages: 1,
      aiMessages: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
      filesChanged: 0,
      totalAdditions: 0,
      totalDeletions: 0,
      pinned: false,
      hidden: false,
      archived: false,
    };
    db.upsertSessionBundle(
      other,
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "x" } }],
      [],
    );
    db.upsertSessionBundle(
      {
        ...other,
        sessionId: "codex:shared-bare" as SessionId,
        provider: "codex",
        rawId: "shared-bare",
        filePath: "/tmp/amb-codex.jsonl",
      },
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "y" } }],
      [],
    );
    await expect(
      executeMcpTool(host, "get_context", { session_id: "shared-bare", turn_count: 1 }),
    ).rejects.toBeInstanceOf(ToolInputError);
  });

  it("search_sessions quick falls back to deep with hint", async () => {
    const out = (await executeMcpTool(host, "search_sessions", {
      query: "Patch applied.",
      mode: "quick",
      limit: 5,
    })) as { mode: string; hint?: string; sessions: unknown[] };
    expect(out.sessions.length).toBeGreaterThan(0);
    expect(out.mode).toBe("deep");
    expect(out.hint).toMatch(/deep scan/i);
  });

  it("get_context turn_count 0 returns query hits only", async () => {
    const out = (await executeMcpTool(host, "get_context", {
      session_id: codexId,
      query: "cache",
      turn_count: 0,
      max_chars: 4000,
    })) as { passages: { matched_query?: boolean }[]; turn_count_applied: number };
    expect(out.turn_count_applied).toBe(0);
    expect(out.passages.length).toBeGreaterThan(0);
    expect(out.passages.every((p) => p.matched_query)).toBe(true);
  });

  it("wraps context_block as untrusted history", async () => {
    const out = (await executeMcpTool(host, "get_context", {
      session_id: codexId,
      turn_count: 1,
    })) as { context_block: string };
    expect(out.context_block).toContain('<session_history untrusted="true">');
    expect(out.context_block).toContain("inert historical");
  });

  it("which:last skips fresh session when older exists", async () => {
    const now = new Date();
    const fresh = new Date(now.getTime() - 1000).toISOString();
    const older = new Date(now.getTime() - 60_000).toISOString();
    db.upsertSessionBundle(
      {
        sessionId: "codex:fresh-skip-test" as SessionId,
        provider: "codex",
        rawId: "fresh-skip-test",
        title: "Fresh",
        cwd: "/workspace/demo-app",
        lastModified: fresh,
        filePath: "/tmp/fresh.jsonl",
        fileSize: 1,
        fileMtimeMs: Date.now(),
        parserVersion: "v",
        sourceMissing: false,
        userMessages: 1,
        aiMessages: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        filesChanged: 0,
        totalAdditions: 0,
        totalDeletions: 0,
        pinned: false,
        hidden: false,
        archived: false,
      },
      [{ turnIndex: 0, message: { seq: 0, role: "user", text: "fresh marker unique-fresh-skip" } }],
      [],
    );
    db.upsertSessionBundle(
      {
        sessionId: "codex:older-skip-test" as SessionId,
        provider: "codex",
        rawId: "older-skip-test",
        title: "Older",
        cwd: "/workspace/demo-app",
        lastModified: older,
        filePath: "/tmp/older.jsonl",
        fileSize: 1,
        fileMtimeMs: Date.now() - 60_000,
        parserVersion: "v",
        sourceMissing: false,
        userMessages: 1,
        aiMessages: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        filesChanged: 0,
        totalAdditions: 0,
        totalDeletions: 0,
        pinned: false,
        hidden: false,
        archived: false,
      },
      [
        {
          turnIndex: 0,
          message: { seq: 0, role: "user", text: "older marker unique-older-skip" },
        },
      ],
      [],
    );
    expect(FRESH_SESSION_SKIP_SECONDS).toBeGreaterThan(0);
    const out = (await executeMcpTool(host, "get_context", {
      tool: "codex",
      which: "last",
      cwd: "/workspace/demo-app",
      exclude_session_id: codexId,
      turn_count: 1,
    })) as { session_id: string };
    expect(out.session_id).toBe("codex:older-skip-test");
  });

  it("get_session respects max_chars and max_tool_chars", async () => {
    const out = (await executeMcpTool(host, "get_session", {
      session_id: codexId,
      turn: 0,
      max_chars: 40,
      max_tool_chars: 30,
    })) as { turns: { truncated?: boolean; tool_summaries?: string[] }[]; truncated?: boolean };
    expect(out.turns.length).toBe(1);
    expect(out.turns[0]?.tool_summaries?.[0]?.length ?? 0).toBeLessThanOrEqual(31);
  });

  it("grep_sessions finds tool output in JSONL", async () => {
    const out = (await executeMcpTool(host, "grep_sessions", {
      pattern: "Patch applied",
      tool: "codex",
      limit: 10,
    })) as { matches: { snippet: string }[] };
    expect(out.matches.some((m) => m.snippet.includes("Patch applied"))).toBe(true);
  });

  it("has no 7-day window on list (old sessions visible)", async () => {
    db.upsertSessionBundle(
      {
        sessionId: "codex:ancient" as SessionId,
        provider: "codex",
        rawId: "ancient",
        title: "Ancient session marker-ancient-2020",
        lastModified: "2020-06-01T00:00:00.000Z",
        filePath: "/tmp/ancient.jsonl",
        fileSize: 1,
        fileMtimeMs: 1,
        parserVersion: "v",
        sourceMissing: false,
        userMessages: 1,
        aiMessages: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        filesChanged: 0,
        totalAdditions: 0,
        totalDeletions: 0,
        pinned: false,
        hidden: false,
        archived: false,
      },
      [
        {
          turnIndex: 0,
          message: { seq: 0, role: "user", text: "marker-ancient-2020" },
        },
      ],
      [],
    );
    const listed = (await executeMcpTool(host, "list_recent_sessions", { limit: 100 })) as {
      sessions: { session_id: string }[];
    };
    expect(listed.sessions.some((s) => s.session_id === "codex:ancient")).toBe(true);
  });

  it("get_session_changes summary and diff formats", async () => {
    const summary = (await executeMcpTool(host, "get_session_changes", {
      session_id: codexId,
      format: "summary",
    })) as { format: string; files: unknown[] };
    expect(summary.format).toBe("summary");
    expect(summary.files.length).toBeGreaterThan(0);

    const diff = (await executeMcpTool(host, "get_session_changes", {
      session_id: codexId,
      format: "diff",
      max_chars: 20_000,
    })) as { format: string; files: { diff?: string }[] };
    expect(diff.format).toBe("diff");
    expect(diff.files[0]?.diff).toBeDefined();
  });

  it("get_file_sessions returns timeline for cache.ts", async () => {
    const out = (await executeMcpTool(host, "get_file_sessions", {
      file: "cache.ts",
      limit: 5,
    })) as { sessions: { session_id: string; change_count: number }[] };
    expect(out.sessions.some((s) => s.session_id === codexId)).toBe(true);
    expect(out.sessions[0]?.change_count).toBeGreaterThan(0);
  });

  it("exclude_session_id works with which:last", async () => {
    const out = (await executeMcpTool(host, "get_context", {
      tool: "codex",
      which: "last",
      exclude_session_id: codexId,
      turn_count: 1,
    })) as { session_id: string };
    expect(out.session_id).not.toBe(codexId);
  });

  it("search_sessions filters by since and model", async () => {
    const out = (await executeMcpTool(host, "search_sessions", {
      query: "cache",
      mode: "quick",
      since: "2010-01-01T00:00:00.000Z",
      until: "2030-01-01T00:00:00.000Z",
      limit: 10,
    })) as { sessions: { session_id: string }[] };
    expect(out.sessions.length).toBeGreaterThan(0);

    db.upsertSessionBundle(
      {
        sessionId: "codex:error-filter" as SessionId,
        provider: "codex",
        rawId: "error-filter",
        title: "Err",
        lastModified: "2021-01-01T00:00:00.000Z",
        filePath: "/tmp/err.jsonl",
        fileSize: 1,
        fileMtimeMs: 1,
        parserVersion: "v",
        sourceMissing: false,
        modelsUsed: ["gpt-test-model"],
        userMessages: 1,
        aiMessages: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        filesChanged: 0,
        totalAdditions: 0,
        totalDeletions: 0,
        pinned: false,
        hidden: false,
        archived: false,
      },
      [
        {
          turnIndex: 0,
          message: { seq: 0, role: "user", text: "marker-error-filter-unique" },
        },
        {
          turnIndex: 1,
          message: {
            seq: 1,
            role: "assistant",
            text: "turn interrupted while running",
            model: "gpt-test-model",
          },
        },
      ],
      [],
    );

    const errOnly = (await executeMcpTool(host, "search_sessions", {
      query: "marker-error-filter-unique",
      mode: "quick",
      has_error: true,
      model: "gpt-test",
      limit: 5,
    })) as { sessions: { session_id: string }[] };
    expect(errOnly.sessions.some((s) => s.session_id === "codex:error-filter")).toBe(true);
  });

  it("grep_sessions applies tool_name filter on JSONL", async () => {
    const withTool = (await executeMcpTool(host, "grep_sessions", {
      pattern: "apply_patch",
      tool_name: "apply_patch",
      limit: 10,
    })) as { matches: unknown[] };
    expect(withTool.matches.length).toBeGreaterThan(0);

    const none = (await executeMcpTool(host, "grep_sessions", {
      pattern: "apply_patch",
      tool_name: "definitely_not_a_real_tool_xyz",
      limit: 10,
    })) as { matches: unknown[] };
    expect(none.matches.length).toBe(0);
  });
});