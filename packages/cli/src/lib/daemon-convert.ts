import fs from "node:fs";
import nodePath from "node:path";

import {
  convertClaudeJsonlLinesToCodexLines,
  convertCodexJsonlLinesToClaudeLines,
  resolveDataDir,
  type SessionHubDatabase,
  type SessionId,
} from "@session-hub/core";

export interface ConvertHttpBody {
  session_id: SessionId;
  /** Contract field. */
  direction?: "claude_to_codex" | "codex_to_claude" | undefined;
  /** CLI-friendly alias. */
  to?: "claude" | "codex" | undefined;
  from_turn?: number | undefined;
  out_path?: string | undefined;
}

export function resolveConvertDirection(
  body: ConvertHttpBody,
): "claude_to_codex" | "codex_to_claude" {
  if (body.direction) {
    return body.direction;
  }
  if (body.to === "codex") {
    return "claude_to_codex";
  }
  if (body.to === "claude") {
    return "codex_to_claude";
  }
  throw new Error('Provide direction or to: "claude" | "codex"');
}

export function executeConvert(
  db: SessionHubDatabase,
  body: ConvertHttpBody,
): { session_id: SessionId; output_path: string; lines: string[] } {
  const direction = resolveConvertDirection(body);
  const session = db.getSessionById(body.session_id);
  if (!session) {
    throw new Error("session not found");
  }
  if (!fs.existsSync(session.filePath)) {
    throw new Error("source JSONL missing");
  }

  const rawLines = fs
    .readFileSync(session.filePath, "utf8")
    .split("\n")
    .filter(Boolean);
  const fromTurn = body.from_turn ?? 0;
  const clipped =
    fromTurn > 0
      ? clipJsonlByTurn(rawLines, fromTurn, session.provider)
      : rawLines;

  let converted: string[];
  if (direction === "claude_to_codex") {
    converted = convertClaudeJsonlLinesToCodexLines(clipped, session);
  } else {
    converted = convertCodexJsonlLinesToClaudeLines(clipped, session);
  }

  const dest =
    body.out_path ??
    nodePath.join(
      resolveDataDir(),
      "converted",
      `${body.session_id.replace(":", "_")}-${direction}.jsonl`,
    );
  fs.mkdirSync(nodePath.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, `${converted.join("\n")}\n`, "utf8");

  return {
    session_id: body.session_id,
    output_path: dest,
    lines: converted,
  };
}

function clipJsonlByTurn(
  lines: string[],
  fromTurn: number,
  provider: string,
): string[] {
  if (provider !== "codex" && provider !== "claude") {
    return lines;
  }
  let turn = 0;
  const out: string[] = [];
  for (const line of lines) {
    if (provider === "codex") {
      try {
        const row = JSON.parse(line) as { type?: string };
        if (row.type === "turn_context") {
          turn++;
        }
      } catch {
        /* keep */
      }
      if (turn <= fromTurn + 1) {
        out.push(line);
      }
    } else {
      out.push(line);
    }
  }
  return out.length > 0 ? out : lines;
}