export interface DiffLine {
  type: "add" | "del" | "ctx" | "hunk";
  text: string;
  oldNum?: number;
  newNum?: number;
}

export function parseUnifiedDiff(diff: string): DiffLine[] {
  const lines = diff.replace(/\r\n/g, "\n").split("\n");
  const out: DiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;
  for (const line of lines) {
    if (line.startsWith("@@")) {
      const m = line.match(/@@ -(\d+)(?:,\d+)? \+(\d+)/);
      if (m) {
        oldLine = parseInt(m[1], 10);
        newLine = parseInt(m[2], 10);
      }
      out.push({ type: "hunk", text: line });
      continue;
    }
    if (line.startsWith("+++") || line.startsWith("---")) {
      out.push({ type: "ctx", text: line });
      continue;
    }
    if (line.startsWith("+")) {
      out.push({ type: "add", text: line.slice(1), newNum: newLine });
      newLine++;
      continue;
    }
    if (line.startsWith("-")) {
      out.push({ type: "del", text: line.slice(1), oldNum: oldLine });
      oldLine++;
      continue;
    }
    const body = line.startsWith(" ") ? line.slice(1) : line;
    out.push({ type: "ctx", text: body, oldNum: oldLine, newNum: newLine });
    oldLine++;
    newLine++;
  }
  return out;
}