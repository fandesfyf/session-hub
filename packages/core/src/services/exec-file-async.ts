import { execFile as execFileCb } from "node:child_process";
import { promisify } from "node:util";

const defaultExecFile = promisify(execFileCb);

export type ExecFileAsync = typeof defaultExecFile;

export async function execFileStdout(
  file: string,
  args: string[],
  timeoutMs: number,
  execFile: ExecFileAsync = defaultExecFile,
): Promise<string | undefined> {
  try {
    const { stdout } = await execFile(file, args, {
      encoding: "utf8",
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
    });
    const text = typeof stdout === "string" ? stdout : String(stdout);
    const trimmed = text.trim();
    return trimmed || undefined;
  } catch {
    return undefined;
  }
}