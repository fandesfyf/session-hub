import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

export type JsonlLineHandler = (
  line: string,
  lineNumber: number,
) => void | Promise<void>;

/** Stream a JSONL file line-by-line (no whole-file read). */
export async function streamJsonlLines(
  filePath: string,
  onLine: JsonlLineHandler,
): Promise<void> {
  const input = createReadStream(filePath, { encoding: "utf8" });
  const rl = createInterface({ input, crlfDelay: Infinity });
  let lineNumber = 0;
  for await (const raw of rl) {
    lineNumber++;
    const line = raw.trim();
    if (!line) continue;
    await onLine(line, lineNumber);
  }
}

export function safeParseJson(line: string): unknown | undefined {
  try {
    return JSON.parse(line) as unknown;
  } catch {
    return undefined;
  }
}