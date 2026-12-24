import fs from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const LOG_NAME = "debug.log";
const MAX_BYTES = 2 * 1024 * 1024;

let channel: { append: (value: string) => void } | null | undefined;

function loadVscodeModule(): typeof import("vscode") | undefined {
  try {
    const req =
      typeof require === "function"
        ? require
        : (globalThis as { require?: NodeRequire }).require;
    if (typeof req !== "function") {
      return undefined;
    }
    return req("vscode") as typeof import("vscode");
  } catch {
    return undefined;
  }
}

function outputChannel(): { append: (value: string) => void } | null {
  if (channel !== undefined) {
    return channel;
  }
  const vscode = loadVscodeModule();
  if (!vscode) {
    channel = null;
    return null;
  }
  try {
    channel = vscode.window.createOutputChannel("Session Hub");
    return channel;
  } catch {
    channel = null;
    return null;
  }
}

function logPath(): string {
  const base =
    process.env.SESSION_HUB_DATA_DIR?.trim() ||
    path.join(homedir(), ".local", "share", "session-hub");
  return path.join(base, LOG_NAME);
}

function truncateIfNeeded(file: string): void {
  try {
    const st = fs.statSync(file);
    if (st.size <= MAX_BYTES) {
      return;
    }
    const keep = Math.floor(MAX_BYTES / 2);
    const fd = fs.openSync(file, "r+");
    const buf = Buffer.alloc(keep);
    fs.readSync(fd, buf, 0, keep, st.size - keep);
    fs.ftruncateSync(fd, 0);
    fs.writeSync(fd, buf);
    fs.closeSync(fd);
  } catch {
    /* best-effort */
  }
}

function appendFile(line: string): void {
  try {
    const file = logPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    truncateIfNeeded(file);
    fs.appendFileSync(file, line, "utf8");
  } catch {
    /* read-only FS / tests */
  }
}

/** Timestamped line → Output Channel `Session Hub` + `~/.local/share/session-hub/debug.log`. */
export function debugLog(message: string): void {
  const line = `${new Date().toISOString()} ${message}\n`;
  outputChannel()?.append(line);
  appendFile(line);
}