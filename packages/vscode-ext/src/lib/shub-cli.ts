import { spawn } from "node:child_process";

import * as vscode from "vscode";

import { resolveShubExecutable } from "../daemon-client.js";

export type InstallTarget = "cursor" | "claude" | "codex" | "all";

export const INSTALL_TARGETS: InstallTarget[] = [
  "all",
  "cursor",
  "claude",
  "codex",
];

export function resolveShub(context: vscode.ExtensionContext): string {
  const cfg = vscode.workspace.getConfiguration("sessionHub");
  const configured = cfg.get<string>("shubPath");
  const roots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
  return resolveShubExecutable({
    configuredPath: configured,
    workspaceRoots: roots,
    extensionPath: context.extensionPath,
  });
}

export function runShubCli(
  context: vscode.ExtensionContext,
  args: string[],
): Promise<{ code: number | null; output: string }> {
  const shub = resolveShub(context);
  const isJs = shub.endsWith(".js");
  return new Promise((resolve, reject) => {
    const proc = isJs
      ? spawn(process.execPath, [shub, ...args], {
          stdio: ["ignore", "pipe", "pipe"],
        })
      : spawn(shub, args, { stdio: ["ignore", "pipe", "pipe"] });
    proc.on("error", (err) => {
      reject(err);
    });
    let out = "";
    proc.stdout?.on("data", (c) => {
      out += c.toString();
    });
    proc.stderr?.on("data", (c) => {
      out += c.toString();
    });
    proc.on("close", (code) => resolve({ code, output: out }));
  });
}