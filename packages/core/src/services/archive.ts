import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type {
  ArchiveRecord,
  FileChangeRecord,
  NormalizedMessage,
  NormalizedSession,
  SessionId,
} from "../types.js";

export function sha256File(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

export function sha256String(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

export interface ArchiveVerifyResult {
  ok: boolean;
  reason?: string;
}

export function resolveSessionJsonlArchivePath(session: NormalizedSession): string {
  const candidate = session.sourceFilePath ?? session.filePath;
  if (!candidate.toLowerCase().endsWith(".jsonl")) {
    throw new Error(
      `Session has no JSONL source to archive (indexed path: ${session.filePath})`,
    );
  }
  return candidate;
}

export function archiveSessionJsonl(
  sessionId: SessionId,
  sourceFilePath: string,
  archivesDir: string,
): ArchiveRecord {
  if (!sourceFilePath.toLowerCase().endsWith(".jsonl")) {
    throw new Error(`Archive source must be JSONL, got: ${sourceFilePath}`);
  }
  if (!fs.existsSync(sourceFilePath)) {
    throw new Error(`Source JSONL not found: ${sourceFilePath}`);
  }
  fs.mkdirSync(archivesDir, { recursive: true });

  const safeName = sessionId.replace(/[^a-zA-Z0-9:._-]/g, "_");
  const archiveFileName = `${safeName}-${Date.now()}.jsonl`;
  const archivePath = path.join(archivesDir, archiveFileName);

  fs.copyFileSync(sourceFilePath, archivePath);
  const stat = fs.statSync(archivePath);
  const sha256 = sha256File(archivePath);

  return {
    sessionId,
    archivePath,
    archivedAt: new Date().toISOString(),
    fileSize: stat.size,
    sha256,
  };
}

export function verifyArchive(record: ArchiveRecord): ArchiveVerifyResult {
  if (!fs.existsSync(record.archivePath)) {
    return { ok: false, reason: "Archive file missing on disk" };
  }
  const stat = fs.statSync(record.archivePath);
  if (stat.size !== record.fileSize) {
    return {
      ok: false,
      reason: `Size mismatch: expected ${record.fileSize}, got ${stat.size}`,
    };
  }
  const digest = sha256File(record.archivePath);
  if (digest !== record.sha256) {
    return {
      ok: false,
      reason: `SHA-256 mismatch: expected ${record.sha256}, got ${digest}`,
    };
  }
  return { ok: true };
}

export function restoreArchive(
  record: ArchiveRecord,
  targetPath: string,
): void {
  const check = verifyArchive(record);
  if (!check.ok) {
    throw new Error(check.reason ?? "Archive verification failed");
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.copyFileSync(record.archivePath, targetPath);
}

export interface SessionMarkdownExport {
  markdown: string;
  sessionId: SessionId;
}

function escapeYaml(value: string): string {
  if (/[:#\n\r'"]/u.test(value)) {
    return JSON.stringify(value);
  }
  return value;
}

function frontmatter(session: NormalizedSession): string {
  const lines = [
    "---",
    `session_id: ${escapeYaml(session.sessionId)}`,
    `provider: ${session.provider}`,
    `title: ${escapeYaml(session.title)}`,
    `last_modified: ${session.lastModified}`,
  ];
  if (session.cwd) {
    lines.push(`cwd: ${escapeYaml(session.cwd)}`);
  }
  const jsonlSource = session.sourceFilePath ?? session.filePath;
  if (jsonlSource.toLowerCase().endsWith(".jsonl")) {
    lines.push(`source_file_path: ${escapeYaml(jsonlSource)}`);
  }
  if (session.startTime) {
    lines.push(`start_time: ${session.startTime}`);
  }
  if (session.endTime) {
    lines.push(`end_time: ${session.endTime}`);
  }
  lines.push("---", "");
  return lines.join("\n");
}

function formatMessage(m: NormalizedMessage, roleLabel: string): string {
  const ts = m.timestamp ? ` *(${m.timestamp})*` : "";
  const model = m.model ? ` [${m.model}]` : "";
  return `### ${roleLabel}${model}${ts}\n\n${m.text}\n`;
}

export function exportSessionMarkdown(
  session: NormalizedSession,
  messages: NormalizedMessage[],
  fileChanges?: FileChangeRecord[],
): string {
  const parts = [frontmatter(session), `# ${session.title}`, ""];
  for (const m of messages) {
    const label =
      m.role === "user"
        ? "User"
        : m.role === "assistant"
          ? "Assistant"
          : m.role === "tool"
            ? "Tool"
            : "System";
    parts.push(formatMessage(m, label));
  }
  if (fileChanges && fileChanges.length > 0) {
    parts.push("## File changes", "");
    for (const fc of fileChanges) {
      parts.push(
        `- \`${fc.filePath}\` (${fc.operation}) +${fc.additions}/-${fc.deletions} @ turn ${fc.turnIndex}`,
      );
    }
    parts.push("");
  }
  return parts.join("\n");
}

export function exportSessionsMarkdownBatch(
  items: Array<{
    session: NormalizedSession;
    messages: NormalizedMessage[];
    fileChanges?: FileChangeRecord[];
  }>,
): string {
  return items
    .map((item) =>
      exportSessionMarkdown(
        item.session,
        item.messages,
        item.fileChanges,
      ),
    )
    .join("\n\n---\n\n");
}

export interface ImportedSessionMarkdown {
  sessionId?: SessionId;
  provider?: string;
  title?: string;
  cwd?: string;
  lastModified?: string;
  sourceFilePath?: string;
  body: string;
  messages: Array<{ role: string; text: string }>;
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/;

function parseSimpleYamlFrontmatter(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of block.split("\n")) {
    const m = /^([a-z_]+):\s*(.*)$/i.exec(line.trim());
    if (!m) {
      continue;
    }
    const key = m[1];
    let val = m[2] ?? "";
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) {
      out[key] = val;
    }
  }
  return out;
}

function parseMarkdownMessages(body: string): Array<{ role: string; text: string }> {
  const messages: Array<{ role: string; text: string }> = [];
  const sections = body.split(/^### /m).slice(1);
  for (const section of sections) {
    const nl = section.indexOf("\n");
    if (nl < 0) {
      continue;
    }
    const heading = section.slice(0, nl).trim();
    const text = section.slice(nl + 1).trim();
    let role = "unknown";
    const hLower = heading.toLowerCase();
    if (hLower.startsWith("user")) {
      role = "user";
    } else if (hLower.startsWith("assistant")) {
      role = "assistant";
    } else if (hLower.startsWith("tool")) {
      role = "tool";
    } else if (hLower.startsWith("system")) {
      role = "system";
    }
    messages.push({ role, text });
  }
  return messages;
}

export function importSessionMarkdown(markdown: string): ImportedSessionMarkdown {
  const fmMatch = FRONTMATTER_RE.exec(markdown);
  let meta: Record<string, string> = {};
  let body = markdown;
  if (fmMatch) {
    meta = parseSimpleYamlFrontmatter(fmMatch[1] ?? "");
    body = markdown.slice(fmMatch[0].length);
  }

  const titleMatch = /^#\s+(.+)$/m.exec(body);
  const title = meta.title ?? titleMatch?.[1]?.trim();

  return {
    sessionId: meta.session_id as SessionId | undefined,
    provider: meta.provider,
    title,
    cwd: meta.cwd,
    lastModified: meta.last_modified,
    sourceFilePath: meta.source_file_path,
    body: body.trim(),
    messages: parseMarkdownMessages(body),
  };
}

export function importSessionsMarkdownBatch(
  markdown: string,
): ImportedSessionMarkdown[] {
  const chunks = markdown.split(/\n\n---\n\n/);
  return chunks.filter((c) => c.trim()).map((c) => importSessionMarkdown(c));
}