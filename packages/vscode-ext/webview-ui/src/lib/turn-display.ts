import { splitAssistantThinking } from "./assistant-display.js";
import type { SessionTurn } from "../types.js";

/** Assistant turn with no user message and no visible reply body (thinking/tools only). */
export function isIntermediateTurn(turn: SessionTurn): boolean {
  if (turn.user_text?.trim()) return false;
  const tools = turn.tool_summaries ?? [];
  const raw = turn.assistant_text ?? "";
  const { body } = splitAssistantThinking(raw);
  if (body.trim()) return false;
  if (tools.length > 0) return true;
  if (raw.trim()) return true;
  return false;
}

export type ChatItem =
  | { kind: "turn"; turn: SessionTurn }
  | { kind: "work"; turns: SessionTurn[] };

export function buildChatItems(turns: SessionTurn[]): ChatItem[] {
  const out: ChatItem[] = [];
  let batch: SessionTurn[] = [];
  const flush = () => {
    if (batch.length > 0) {
      out.push({ kind: "work", turns: batch });
      batch = [];
    }
  };
  for (const turn of turns) {
    if (isIntermediateTurn(turn)) {
      batch.push(turn);
    } else {
      flush();
      out.push({ kind: "turn", turn });
    }
  }
  flush();
  return out;
}

export function workSpanSeconds(turns: SessionTurn[]): number | null {
  const ms = turns
    .map((t) => t.timestamp)
    .filter((s): s is string => !!s)
    .map((s) => Date.parse(s))
    .filter((n) => !Number.isNaN(n));
  if (ms.length < 2) return null;
  const span = (Math.max(...ms) - Math.min(...ms)) / 1000;
  return span > 0 ? Math.round(span) : null;
}

export function workSummaryLabel(turns: SessionTurn[]): string {
  const steps = turns.length;
  const secs = workSpanSeconds(turns);
  if (secs !== null) {
    return `工作了 ${secs}s · ${steps} 步`;
  }
  return `思考与执行 · ${steps} 步`;
}