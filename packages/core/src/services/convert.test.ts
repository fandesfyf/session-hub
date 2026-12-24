import fs from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

import type { NormalizedMessage, NormalizedSession } from "../types.js";

import {
  claudeJsonlToMessages,
  codexJsonlToMessages,
  convertClaudeJsonlLinesToCodexLines,
  convertClaudeToCodex,
  convertCodexJsonlLinesToClaudeLines,
  convertCodexToClaude,
  forkSessionFromTurn,
} from "./convert.js";

const baseSession = (): NormalizedSession => ({
  sessionId: "claude:abc",
  provider: "claude",
  rawId: "abc",
  title: "Base",
  lastModified: "2026-12-22T00:00:00Z",
  filePath: "/tmp/a.jsonl",
  fileSize: 1,
  fileMtimeMs: 1,
  parserVersion: "0",
  sourceMissing: false,
  cwd: "/proj",
  userMessages: 2,
  aiMessages: 2,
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
});

const messages: NormalizedMessage[] = [
  { seq: 0, role: "user", text: "Q1", timestamp: "2026-01-01T00:00:00Z" },
  {
    seq: 1,
    role: "assistant",
    text: "A1",
    model: "claude-sonnet-4",
    timestamp: "2026-01-01T00:01:00Z",
  },
  { seq: 2, role: "user", text: "Q2" },
  { seq: 3, role: "assistant", text: "A2", model: "claude-sonnet-4" },
];

describe("convert", () => {
  it("forks session at turn index without mutating source", () => {
    const session = baseSession();
    const fork = forkSessionFromTurn(session, messages, 0, {
      newRawId: "fork-1",
      now: "2026-12-22T12:00:00Z",
    });
    expect(session.rawId).toBe("abc");
    expect(fork.turns).toHaveLength(1);
    expect(fork.messages).toHaveLength(2);
    expect(fork.session.parentSessionId).toBe("claude:abc");
    expect(fork.jsonlLines.length).toBeGreaterThan(1);
  });

  it("converts Claude messages to Codex JSONL and back", () => {
    const session = baseSession();
    const codexLines = convertClaudeToCodex(session, messages);
    expect(codexLines.some((l) => l.includes("session_meta"))).toBe(true);
    const parsed = codexJsonlToMessages(codexLines);
    expect(parsed.length).toBeGreaterThanOrEqual(2);

    const claudeLines = convertCodexToClaude(
      { ...session, provider: "codex", sessionId: "codex:x", rawId: "x" },
      messages,
    );
    expect(claudeLines[0]).toContain("converted_from");
  });

  it("converts real Codex fixture JSONL to Claude messages", () => {
    const fixture = join(repoRoot, "fixtures/codex/minimal-session.jsonl");
    const lines = fs.readFileSync(fixture, "utf8").split("\n").filter(Boolean);
    const messages = codexJsonlToMessages(lines);
    expect(messages.filter((m) => m.role === "user").length).toBeGreaterThanOrEqual(1);
    expect(messages.filter((m) => m.role === "assistant").length).toBeGreaterThanOrEqual(1);
    const claude = convertCodexJsonlLinesToClaudeLines(lines, {
      ...baseSession(),
      provider: "codex",
      sessionId: "codex:a1111111-1111-4111-8111-111111111111",
      rawId: "a1111111-1111-4111-8111-111111111111",
    });
    const parsed = claudeJsonlToMessages(claude.filter((l) => l.includes('"message"')));
    expect(parsed.length).toBeGreaterThanOrEqual(2);
  });

  it("parses Claude JSONL lines and round-trips line converters", () => {
    const claudeLine = JSON.stringify({
      message: { role: "user", content: [{ type: "text", text: "hi" }] },
      timestamp: "t1",
    });
    const msgs = claudeJsonlToMessages([claudeLine]);
    expect(msgs[0]?.text).toBe("hi");

    const session = baseSession();
    const codex = convertClaudeJsonlLinesToCodexLines([claudeLine], session);
    const back = convertCodexJsonlLinesToClaudeLines(codex, session);
    expect(back.length).toBeGreaterThan(0);
  });
});