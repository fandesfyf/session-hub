import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { NormalizedMessage, NormalizedSession } from "../types.js";

import {
  archiveSessionJsonl,
  exportSessionMarkdown,
  importSessionMarkdown,
  importSessionsMarkdownBatch,
  resolveSessionJsonlArchivePath,
  restoreArchive,
  verifyArchive,
} from "./archive.js";

describe("archive", () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const d of tmpDirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
    tmpDirs.length = 0;
  });

  const sampleSession = (): NormalizedSession => ({
    sessionId: "codex:test-1",
    provider: "codex",
    rawId: "test-1",
    title: "Demo session",
    cwd: "/tmp/proj",
    lastModified: "2026-12-22T10:00:00.000Z",
    filePath: "/tmp/proj/session.jsonl",
    fileSize: 10,
    fileMtimeMs: 1,
    parserVersion: "0.0.0",
    sourceMissing: false,
    userMessages: 1,
    aiMessages: 1,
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

  it("sanitizes session id colons in archive file names", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shub-arch-colon-"));
    tmpDirs.push(root);
    const source = path.join(root, "src.jsonl");
    fs.writeFileSync(source, '{"type":"msg"}\n');
    const archivesDir = path.join(root, "archives");
    const record = archiveSessionJsonl("codex:test-1-1798450861852", source, archivesDir);
    expect(path.basename(record.archivePath)).toMatch(/^codex_test-1-1798450861852-/);
    expect(path.basename(record.archivePath)).not.toContain(":");
    expect(verifyArchive(record).ok).toBe(true);
  });

  it("archives JSONL with sha256 verification and restore", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shub-arch-"));
    tmpDirs.push(root);
    const source = path.join(root, "src.jsonl");
    fs.writeFileSync(source, '{"type":"msg"}\n');
    const archivesDir = path.join(root, "archives");
    const record = archiveSessionJsonl("codex:test-1", source, archivesDir);
    expect(record.fileSize).toBeGreaterThan(0);
    expect(verifyArchive(record).ok).toBe(true);

    const target = path.join(root, "restored.jsonl");
    restoreArchive(record, target);
    expect(fs.readFileSync(target, "utf8")).toBe(fs.readFileSync(source, "utf8"));
  });

  it("uses source_file_path from markdown import for JSONL archive", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shub-import-arch-"));
    tmpDirs.push(root);
    const jsonl = path.join(root, "original.jsonl");
    fs.writeFileSync(jsonl, '{"type":"line"}\n');
    const mdPath = path.join(root, "note.md");
    const session = sampleSession();
    const md = exportSessionMarkdown(session, [{ seq: 0, role: "user", text: "x" }]);
    fs.writeFileSync(mdPath, md);
    const imported = importSessionMarkdown(md);
    expect(imported.sourceFilePath).toBe(session.filePath);
    const importedSession: NormalizedSession = {
      ...session,
      filePath: mdPath,
      sourceFilePath: jsonl,
    };
    const archivesDir = path.join(root, "archives");
    const record = archiveSessionJsonl(
      session.sessionId,
      resolveSessionJsonlArchivePath(importedSession),
      archivesDir,
    );
    expect(fs.readFileSync(record.archivePath, "utf8")).toBe('{"type":"line"}\n');
  });

  it("exports and imports markdown round-trip", () => {
    const session = sampleSession();
    const messages: NormalizedMessage[] = [
      { seq: 0, role: "user", text: "Hello" },
      { seq: 1, role: "assistant", text: "Hi there", model: "gpt-4o" },
    ];
    const md = exportSessionMarkdown(session, messages);
    const imported = importSessionMarkdown(md);
    expect(imported.sessionId).toBe("codex:test-1");
    expect(imported.title).toBe("Demo session");
    expect(imported.messages).toHaveLength(2);
    expect(imported.messages[0]?.role).toBe("user");

    const batch = exportSessionMarkdown(session, messages) + "\n\n---\n\n" + md;
    expect(importSessionsMarkdownBatch(batch)).toHaveLength(2);
  });
});