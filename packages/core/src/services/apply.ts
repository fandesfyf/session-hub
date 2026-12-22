import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { ApplyAction, ApplyHistoryRecord, SessionId } from "../types.js";
import { sha256String } from "./archive.js";

export interface ApplyEngineResult {
  success: boolean;
  conflict?: boolean;
  conflictReason?: string;
  record?: ApplyHistoryRecord;
}

export function defaultUndoDir(): string {
  return path.join(
    os.homedir(),
    ".local",
    "share",
    "session-hub",
    "undo",
  );
}

export type LineEndingStyle = "lf" | "crlf";

export function detectLineEnding(content: string): LineEndingStyle {
  return content.includes("\r\n") ? "crlf" : "lf";
}

export function normalizeToLineEnding(
  content: string,
  style: LineEndingStyle,
): string {
  const lf = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (style === "crlf") {
    return lf.replace(/\n/g, "\r\n");
  }
  return lf;
}

function readFileUtf8(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

function writeBackup(
  undoDir: string,
  sessionId: SessionId,
  turnIndex: number,
  content: string,
): string {
  fs.mkdirSync(undoDir, { recursive: true });
  const safe =
    `${sessionId.replace(/[^a-zA-Z0-9:._-]/g, "_")}_t${turnIndex}_` +
    `${crypto.randomBytes(4).toString("hex")}.bak`;
  const backupPath = path.join(undoDir, safe);
  fs.writeFileSync(backupPath, content, "utf8");
  return backupPath;
}

export interface ApplyEditParams {
  sessionId: SessionId;
  turnIndex: number;
  filePath: string;
  newContent: string;
  undoDir?: string;
}

/**
 * Apply new file content: backup previous bytes, preserve LF/CRLF style, record history.
 */
export function applyEdit(params: ApplyEditParams): ApplyEngineResult {
  const undoDir = params.undoDir ?? defaultUndoDir();
  const target = params.filePath;
  const before = readFileUtf8(target);
  const beforeSha = before === null ? sha256String("") : sha256String(before);

  const lineStyle =
    before !== null ? detectLineEnding(before) : detectLineEnding(params.newContent);
  const toWrite = normalizeToLineEnding(params.newContent, lineStyle);

  fs.mkdirSync(path.dirname(target), { recursive: true });
  const backupPath = writeBackup(
    undoDir,
    params.sessionId,
    params.turnIndex,
    before ?? "",
  );

  fs.writeFileSync(target, toWrite, "utf8");
  const afterSha = sha256String(toWrite);

  const record: ApplyHistoryRecord = {
    sessionId: params.sessionId,
    turnIndex: params.turnIndex,
    filePath: target,
    action: "apply",
    beforeSha256: beforeSha,
    afterSha256: afterSha,
    backupPath,
    appliedAt: new Date().toISOString(),
  };

  return { success: true, record };
}

export interface UndoReapplyParams {
  history: ApplyHistoryRecord;
  /** Expected current file hash (usually `history.afterSha256` for undo target state). */
  expectedCurrentSha256: string;
  /** Content to write when applying undo/reapply. */
  replacementContent: string;
  action: Extract<ApplyAction, "undo" | "reapply">;
  undoDir?: string;
}

function verifyCurrentSha(
  filePath: string,
  expectedSha256: string,
): ApplyEngineResult | null {
  const current = readFileUtf8(filePath);
  const currentSha =
    current === null ? sha256String("") : sha256String(current);
  if (currentSha !== expectedSha256) {
    return {
      success: false,
      conflict: true,
      conflictReason: `File was modified outside session-hub: expected sha256 ${expectedSha256}, found ${currentSha}. Refusing to overwrite.`,
    };
  }
  return null;
}

export function undoApply(params: UndoReapplyParams): ApplyEngineResult {
  const conflict = verifyCurrentSha(
    params.history.filePath,
    params.expectedCurrentSha256,
  );
  if (conflict) {
    return conflict;
  }

  const undoDir = params.undoDir ?? defaultUndoDir();
  const before = readFileUtf8(params.history.filePath) ?? "";
  const beforeSha = sha256String(before);
  const lineStyle = detectLineEnding(before);
  const toWrite = normalizeToLineEnding(params.replacementContent, lineStyle);

  const backupPath = writeBackup(
    undoDir,
    params.history.sessionId,
    params.history.turnIndex,
    before,
  );

  fs.writeFileSync(params.history.filePath, toWrite, "utf8");
  const afterSha = sha256String(toWrite);

  const record: ApplyHistoryRecord = {
    sessionId: params.history.sessionId,
    turnIndex: params.history.turnIndex,
    filePath: params.history.filePath,
    action: "undo",
    beforeSha256: beforeSha,
    afterSha256: afterSha,
    backupPath,
    appliedAt: new Date().toISOString(),
  };

  return { success: true, record };
}

export function reapplyEdit(params: UndoReapplyParams): ApplyEngineResult {
  const conflict = verifyCurrentSha(
    params.history.filePath,
    params.expectedCurrentSha256,
  );
  if (conflict) {
    return conflict;
  }

  const undoDir = params.undoDir ?? defaultUndoDir();
  const before = readFileUtf8(params.history.filePath) ?? "";
  const beforeSha = sha256String(before);
  const lineStyle = detectLineEnding(before);
  const toWrite = normalizeToLineEnding(params.replacementContent, lineStyle);

  const backupPath = writeBackup(
    undoDir,
    params.history.sessionId,
    params.history.turnIndex,
    before,
  );

  fs.writeFileSync(params.history.filePath, toWrite, "utf8");
  const afterSha = sha256String(toWrite);

  const record: ApplyHistoryRecord = {
    sessionId: params.history.sessionId,
    turnIndex: params.history.turnIndex,
    filePath: params.history.filePath,
    action: "reapply",
    beforeSha256: beforeSha,
    afterSha256: afterSha,
    backupPath,
    appliedAt: new Date().toISOString(),
  };

  return { success: true, record };
}

export function restoreFromBackup(backupPath: string): string {
  return fs.readFileSync(backupPath, "utf8");
}

/** Undo using a prior apply record: restore `before` content from backup file. */
export function undoFromApplyRecord(
  applyRecord: ApplyHistoryRecord,
  undoDir?: string,
): ApplyEngineResult {
  let replacement: string;
  try {
    replacement = restoreFromBackup(applyRecord.backupPath);
  } catch {
    return {
      success: false,
      conflictReason: `Backup missing: ${applyRecord.backupPath}`,
    };
  }

  return undoApply({
    history: applyRecord,
    expectedCurrentSha256: applyRecord.afterSha256,
    replacementContent: replacement,
    action: "undo",
    undoDir,
  });
}

/** Reapply after undo: write content that matches original `afterSha256`. */
export function reapplyFromApplyRecord(
  applyRecord: ApplyHistoryRecord,
  reappliedContent: string,
  undoDir?: string,
): ApplyEngineResult {
  return reapplyEdit({
    history: applyRecord,
    expectedCurrentSha256: applyRecord.beforeSha256,
    replacementContent: reappliedContent,
    action: "reapply",
    undoDir,
  });
}