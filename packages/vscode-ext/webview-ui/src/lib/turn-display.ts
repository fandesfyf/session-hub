import { splitAssistantThinking } from "./assistant-display.js";
import { t } from "./i18n.js";
import type { SessionTurn } from "../types.js";

export function visibleAssistantBody(turn: SessionTurn): string {
  const { body } = splitAssistantThinking(turn.assistant_text ?? "");
  return body.trim();
}

/** Turn with no visible reply body — thinking, tools, or empty assistant only. */
export function isWorkStepTurn(turn: SessionTurn): boolean {
  if (visibleAssistantBody(turn)) return false;
  const tools = turn.tool_summaries ?? [];
  const raw = (turn.assistant_text ?? "").trim();
  return tools.length > 0 || raw.length > 0;
}

/** @deprecated use isWorkStepTurn */
export function isIntermediateTurn(turn: SessionTurn): boolean {
  return isWorkStepTurn(turn);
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
  const withoutUser = (turn: SessionTurn): SessionTurn => ({
    ...turn,
    user_text: undefined,
  });

  for (const turn of turns) {
    if (isWorkStepTurn(turn)) {
      if (turn.user_text?.trim() && batch.length === 0) {
        out.push({
          kind: "turn",
          turn: {
            ...turn,
            assistant_text: undefined,
            tool_summaries: undefined,
          },
        });
      }
      batch.push(withoutUser(turn));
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

export function formatWorkSpanLabel(seconds: number): string {
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    return m > 0
      ? t("turn.workedHoursMinutes", { h, m })
      : t("turn.workedHours", { h });
  }
  if (seconds >= 60) {
    return t("turn.workedMinutes", { m: Math.round(seconds / 60) });
  }
  return t("turn.workedSeconds", { s: seconds });
}

export function workSummaryLabel(turns: SessionTurn[]): string {
  const steps = turns.length;
  const secs = workSpanSeconds(turns);
  if (secs !== null) return formatWorkSpanLabel(secs);
  return t("turn.thinkingSteps", { steps });
}