import fs from "node:fs";
import Database from "better-sqlite3";
import { homedir } from "node:os";
import { join } from "node:path";

/** Parse `composerData:<uuid>` JSON from Cursor `state.vscdb` (read-only). */
export function extractModelNameFromComposerDataJson(jsonText: string): string | undefined {
  try {
    const o = JSON.parse(jsonText) as {
      modelConfig?: {
        modelName?: string;
        selectedModels?: Array<{ modelId?: string }>;
      };
    };
    const name = o.modelConfig?.modelName?.trim();
    if (name) {
      return name;
    }
    const fromSelected = o.modelConfig?.selectedModels?.[0]?.modelId?.trim();
    return fromSelected || undefined;
  } catch {
    return undefined;
  }
}

export function defaultCursorStateVscdbPath(): string {
  return join(homedir(), ".config", "Cursor", "User", "globalStorage", "state.vscdb");
}

/** Best-effort read-only lookup; returns undefined when DB is missing or locked. */
export function lookupCursorComposerModel(
  rawId: string,
  dbPath: string = defaultCursorStateVscdbPath(),
): string | undefined {
  if (!rawId || !fs.existsSync(dbPath)) {
    return undefined;
  }
  let db: Database.Database | undefined;
  try {
    db = new Database(dbPath, { readonly: true, fileMustExist: true });
    const row = db
      .prepare("SELECT value FROM cursorDiskKV WHERE key = ?")
      .get(`composerData:${rawId}`) as { value: Buffer | string } | undefined;
    if (!row?.value) {
      return undefined;
    }
    const text =
      typeof row.value === "string" ? row.value : row.value.toString("utf8");
    return extractModelNameFromComposerDataJson(text);
  } catch {
    return undefined;
  } finally {
    db?.close();
  }
}