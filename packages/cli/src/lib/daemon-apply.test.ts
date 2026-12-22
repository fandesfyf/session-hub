import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";
import { SessionHubDatabase, type SessionId } from "@session-hub/core";

import { executeApplyChange } from "./daemon-apply.js";

describe("executeApplyChange", () => {
  const tmpDirs: string[] = [];
  const sessionId = "cursor:apply-test" as SessionId;

  afterEach(() => {
    for (const d of tmpDirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
    tmpDirs.length = 0;
  });

  function seedDb(): { db: SessionHubDatabase; file: string; undoDir: string } {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shub-daemon-apply-"));
    tmpDirs.push(root);
    const file = path.join(root, "target.txt");
    fs.writeFileSync(file, "v1", "utf8");
    const undoDir = path.join(root, "undo");
    const db = new SessionHubDatabase({ memory: true });
    db.upsertSessionBundle(
      {
        sessionId,
        provider: "cursor",
        rawId: "apply-test",
        title: "apply",
        lastModified: "2026-01-01T00:00:00.000Z",
        filePath: "/nope.jsonl",
        fileSize: 0,
        fileMtimeMs: 0,
        parserVersion: "v1",
        sourceMissing: true,
        userMessages: 0,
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
      [],
      [],
    );
    return { db, file, undoDir };
  }

  it("apply → undo → reapply with history", async () => {
    const { db, file, undoDir } = seedDb();

    const applied = await executeApplyChange(
      db,
      {
        session_id: sessionId,
        turn_index: 1,
        file_path: file,
        action: "apply",
        new_content: "v2",
      },
      undoDir,
    );
    expect(applied.ok).toBe(true);
    if (applied.ok) {
      expect(applied.data.applied).toBe(true);
    }
    expect(fs.readFileSync(file, "utf8")).toBe("v2");

    const undone = await executeApplyChange(
      db,
      {
        session_id: sessionId,
        turn_index: 1,
        file_path: file,
        action: "undo",
      },
      undoDir,
    );
    expect(undone.ok).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toBe("v1");

    const reapplied = await executeApplyChange(
      db,
      {
        session_id: sessionId,
        turn_index: 1,
        file_path: file,
        action: "reapply",
        new_content: "v2",
      },
      undoDir,
    );
    expect(reapplied.ok).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toBe("v2");

    const history = db.getApplyHistory(sessionId, 10);
    expect(history.length).toBeGreaterThanOrEqual(3);

    db.close();
  });

  it("returns 409 when external edit blocks undo", async () => {
    const { db, file, undoDir } = seedDb();
    await executeApplyChange(
      db,
      {
        session_id: sessionId,
        turn_index: 2,
        file_path: file,
        action: "apply",
        new_content: "v2",
      },
      undoDir,
    );
    fs.writeFileSync(file, "user-edit", "utf8");

    const undo = await executeApplyChange(
      db,
      {
        session_id: sessionId,
        turn_index: 2,
        file_path: file,
        action: "undo",
      },
      undoDir,
    );
    expect(undo.ok).toBe(false);
    if (!undo.ok) {
      expect(undo.status).toBe(409);
      expect(undo.data.conflict).toBe(true);
      expect(undo.data.conflict_reason).toMatch(/modified outside/i);
    }
    db.close();
  });
});