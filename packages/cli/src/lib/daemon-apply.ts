import fs from "node:fs";

import {
  applyEdit,
  defaultUndoDir,
  getProviderAdapter,
  matchesFileQuery,
  normalizeFilePath,
  parseCodexApplyPatch,
  reapplyFromApplyRecord,
  rebuildDiffFromToolCall,
  restoreFromBackup,
  sha256String,
  undoFromApplyRecord,
  type ApplyHistoryRecord,
  type NormalizedSession,
  type NormalizedTurn,
  type SessionHubDatabase,
  type SessionId,
  type ToolCallRecord,
} from "@session-hub/core";

export interface ApplyHttpBody {
  session_id: SessionId;
  turn_index: number;
  file_path: string;
  action: "apply" | "undo" | "reapply";
  dry_run?: boolean | undefined;
  /** Optional when session tool metadata cannot supply content (tests / UI preview). */
  new_content?: string | undefined;
}

export type ApplyHttpResult =
  | {
      ok: true;
      data: {
        action: ApplyHttpBody["action"];
        file_path: string;
        before_sha256: string;
        after_sha256?: string | undefined;
        backup_path?: string | undefined;
        conflict?: boolean | undefined;
        conflict_message?: string | undefined;
        diff_preview?: string | undefined;
        applied: boolean;
      };
    }
  | {
      ok: false;
      status: 409;
      data: {
        success: false;
        conflict: true;
        conflict_reason: string;
      };
    };

function parseToolArgs(tool: ToolCallRecord): Record<string, unknown> {
  if (!tool.argumentsJson) {
    return {};
  }
  try {
    return JSON.parse(tool.argumentsJson) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function pickString(
  obj: Record<string, unknown>,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === "string") {
      return v;
    }
  }
  return undefined;
}

async function loadTurns(session: NormalizedSession): Promise<NormalizedTurn[]> {
  const adapter = getProviderAdapter(session.provider);
  if (!adapter || session.sourceMissing || !fs.existsSync(session.filePath)) {
    return [];
  }
  const parsed = await adapter.parseFile(session.filePath);
  return parsed.turns;
}

export async function deriveNewContentFromSession(
  session: NormalizedSession,
  turnIndex: number,
  filePath: string,
): Promise<string | undefined> {
  const normalizedTarget = normalizeFilePath(filePath, session.cwd);
  const turns = await loadTurns(session);
  const turn = turns.find((t) => t.index === turnIndex);
  if (!turn?.toolCalls?.length) {
    return undefined;
  }

  for (const tool of turn.toolCalls) {
    const content = deriveContentFromTool(
      tool,
      normalizedTarget,
      session.cwd,
      filePath,
    );
    if (content !== undefined) {
      return content;
    }
  }
  return undefined;
}

function deriveContentFromTool(
  tool: ToolCallRecord,
  normalizedTarget: string,
  cwd: string | undefined,
  rawFilePath: string,
): string | undefined {
  const args = parseToolArgs(tool);
  const name = tool.name.toLowerCase();

  const fileInArgs = pickString(args, [
    "file_path",
    "filePath",
    "path",
    "target_file",
  ]);
  if (fileInArgs) {
    const normalized = normalizeFilePath(fileInArgs, cwd);
    if (normalized !== normalizedTarget && normalized !== rawFilePath) {
      const rebuilt = rebuildDiffFromToolCall(tool, cwd);
      const list = Array.isArray(rebuilt) ? rebuilt : rebuilt ? [rebuilt] : [];
      const hit = list.find(
        (r) =>
          r.filePath === normalizedTarget ||
          matchesFileQuery(r.filePath, rawFilePath),
      );
      if (!hit) {
        return undefined;
      }
    }
  }

  if (name === "write" || name === "writefile" || name === "create") {
    return pickString(args, ["content", "contents", "data"]) ?? "";
  }

  if (
    name === "edit" ||
    name === "strreplace" ||
    name === "search_replace"
  ) {
    const oldString = pickString(args, ["old_string", "oldString"]) ?? "";
    const newString = pickString(args, ["new_string", "newString"]) ?? "";
    const current = fs.existsSync(rawFilePath)
      ? fs.readFileSync(rawFilePath, "utf8")
      : "";
    if (oldString && !current.includes(oldString)) {
      return undefined;
    }
    return oldString ? current.replace(oldString, newString) : newString;
  }

  const patch =
    pickString(args, ["patch", "input", "content"]) ??
    (typeof args.patch === "string" ? args.patch : undefined);
  if (patch && (name === "apply_patch" || name === "applypatch")) {
    for (const p of parseCodexApplyPatch(patch)) {
      const normalized = normalizeFilePath(p.filePath, cwd);
      if (normalized !== normalizedTarget && !matchesFileQuery(p.filePath, rawFilePath)) {
        continue;
      }
      if (p.operation === "create") {
        return p.newContent;
      }
      if (p.operation === "delete") {
        return "";
      }
      const current = fs.existsSync(rawFilePath)
        ? fs.readFileSync(rawFilePath, "utf8")
        : p.oldContent;
      if (p.oldContent && current.includes(p.oldContent)) {
        return current.replace(p.oldContent, p.newContent);
      }
      return p.newContent;
    }
  }

  return undefined;
}

export async function executeApplyChange(
  db: SessionHubDatabase,
  body: ApplyHttpBody,
  undoDir?: string,
): Promise<ApplyHttpResult> {
  const session = db.getSessionById(body.session_id);
  if (!session) {
    throw new Error("session not found");
  }

  const dir = undoDir ?? defaultUndoDir();
  const history = db.getApplyHistory(body.session_id, 100);
  const lastApply = history.find(
    (h) =>
      h.action === "apply" &&
      h.turnIndex === body.turn_index &&
      h.filePath === body.file_path,
  );

  if (body.action === "apply") {
    const proposed =
      body.new_content ??
      (await deriveNewContentFromSession(
        session,
        body.turn_index,
        body.file_path,
      ));
    if (proposed === undefined) {
      throw new Error(
        "Could not derive new file content from session turn; pass new_content",
      );
    }
    if (body.dry_run) {
      const before = fs.existsSync(body.file_path)
        ? fs.readFileSync(body.file_path, "utf8")
        : "";
      return {
        ok: true,
        data: {
          action: "apply",
          file_path: body.file_path,
          before_sha256: sha256String(before),
          after_sha256: sha256String(proposed),
          diff_preview: `--- ${body.file_path}\n+++ ${body.file_path}\n`,
          applied: false,
        },
      };
    }
    const result = applyEdit({
      sessionId: body.session_id,
      turnIndex: body.turn_index,
      filePath: body.file_path,
      newContent: proposed,
      undoDir: dir,
    });
    if (!result.success) {
      return conflictResult(result.conflictReason ?? "apply failed");
    }
    db.recordApplyHistory({ ...result.record!, id: undefined });
    return successApplyData("apply", result.record!);
  }

  if (!lastApply) {
    throw new Error("No prior apply record for undo/reapply");
  }

  if (body.action === "undo") {
    if (body.dry_run) {
      const current = fs.existsSync(body.file_path)
        ? sha256String(fs.readFileSync(body.file_path, "utf8"))
        : sha256String("");
      if (current !== lastApply.afterSha256) {
        return conflictResult(
          `File was modified outside session-hub: expected sha256 ${lastApply.afterSha256}, found ${current}. Refusing to overwrite.`,
        );
      }
      return {
        ok: true,
        data: {
          action: "undo",
          file_path: body.file_path,
          before_sha256: lastApply.afterSha256,
          after_sha256: lastApply.beforeSha256,
          backup_path: lastApply.backupPath,
          applied: false,
        },
      };
    }
    const result = undoFromApplyRecord(lastApply, dir);
    if (!result.success) {
      return conflictResult(
        result.conflictReason ?? "undo conflict",
      );
    }
    db.recordApplyHistory({ ...result.record!, id: undefined });
    return successApplyData("undo", result.record!);
  }

  const reappliedContent = body.new_content ?? restoreFromBackup(lastApply.backupPath);
  if (body.dry_run && body.action === "reapply") {
    const current = fs.existsSync(body.file_path)
      ? sha256String(fs.readFileSync(body.file_path, "utf8"))
      : sha256String("");
    if (current !== lastApply.beforeSha256) {
      return conflictResult(
        `File was modified outside session-hub: expected sha256 ${lastApply.beforeSha256}, found ${current}. Refusing to overwrite.`,
      );
    }
    return {
      ok: true,
      data: {
        action: "reapply",
        file_path: body.file_path,
        before_sha256: current,
        after_sha256: lastApply.afterSha256,
        backup_path: lastApply.backupPath,
        applied: false,
      },
    };
  }

  const result = reapplyFromApplyRecord(lastApply, reappliedContent, dir);
  if (!result.success) {
    return conflictResult(result.conflictReason ?? "reapply conflict");
  }
  if (!body.dry_run) {
    db.recordApplyHistory({ ...result.record!, id: undefined });
  }
  return successApplyData("reapply", result.record!, !body.dry_run);
}

function conflictResult(reason: string): ApplyHttpResult {
  return {
    ok: false,
    status: 409,
    data: {
      success: false,
      conflict: true,
      conflict_reason: reason,
    },
  };
}

function successApplyData(
  action: ApplyHttpBody["action"],
  record: ApplyHistoryRecord,
  applied = true,
): ApplyHttpResult {
  return {
    ok: true,
    data: {
      action,
      file_path: record.filePath,
      before_sha256: record.beforeSha256,
      after_sha256: record.afterSha256,
      backup_path: record.backupPath,
      applied,
    },
  };
}