import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { sha256String } from "./archive.js";
import {
  applyEdit,
  detectLineEnding,
  normalizeToLineEnding,
  reapplyFromApplyRecord,
  undoFromApplyRecord,
} from "./apply.js";

describe("apply", () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const d of tmpDirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
    tmpDirs.length = 0;
  });

  it("preserves CRLF on apply", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shub-apply-"));
    tmpDirs.push(root);
    const file = path.join(root, "f.txt");
    fs.writeFileSync(file, "a\r\nb\r\n", "utf8");
    const undoDir = path.join(root, "undo");

    const res = applyEdit({
      sessionId: "cursor:s1",
      turnIndex: 1,
      filePath: file,
      newContent: "a\nb\nc\n",
      undoDir,
    });
    expect(res.success).toBe(true);
    const body = fs.readFileSync(file, "utf8");
    expect(detectLineEnding(body)).toBe("crlf");
    expect(normalizeToLineEnding("x\ny", "crlf")).toBe("x\r\ny");
  });

  it("undo and reapply with external edit conflict", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shub-apply2-"));
    tmpDirs.push(root);
    const file = path.join(root, "g.ts");
    fs.writeFileSync(file, "v1", "utf8");
    const undoDir = path.join(root, "undo");

    const applied = applyEdit({
      sessionId: "codex:s2",
      turnIndex: 2,
      filePath: file,
      newContent: "v2",
      undoDir,
    });
    expect(applied.record).toBeDefined();

    fs.writeFileSync(file, "user-edit", "utf8");
    const undo = undoFromApplyRecord(applied.record!, undoDir);
    expect(undo.success).toBe(false);
    expect(undo.conflict).toBe(true);

    fs.writeFileSync(file, "v2", "utf8");
    const undoOk = undoFromApplyRecord(applied.record!, undoDir);
    expect(undoOk.success).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toBe("v1");

    const reapply = reapplyFromApplyRecord(applied.record!, "v2", undoDir);
    expect(reapply.success).toBe(true);
    expect(sha256String(fs.readFileSync(file, "utf8"))).toBe(
      applied.record!.afterSha256,
    );
  });
});