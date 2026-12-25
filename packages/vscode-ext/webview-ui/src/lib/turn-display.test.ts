import { describe, expect, it } from "vitest";
import {
  buildChatItems,
  isIntermediateTurn,
  isWorkStepTurn,
  workSummaryLabel,
} from "./turn-display.js";
import type { SessionTurn } from "../types.js";

function turn(partial: Partial<SessionTurn> & { turn_index: number }): SessionTurn {
  return partial as SessionTurn;
}

describe("turn display grouping", () => {
  it("treats thinking-only assistant turns as work steps", () => {
    expect(
      isWorkStepTurn(
        turn({
          turn_index: 1,
          assistant_text: "[thinking]\nplan a\n\n",
        }),
      ),
    ).toBe(true);
    expect(isIntermediateTurn(turn({ turn_index: 1, assistant_text: "[thinking]\nplan a\n\n" }))).toBe(
      true,
    );
  });

  it("treats user + thinking-only as work step for merging", () => {
    expect(
      isWorkStepTurn(
        turn({
          turn_index: 1,
          user_text: "帮我写文档",
          assistant_text: "[thinking]\nplan\n\n",
        }),
      ),
    ).toBe(true);
  });

  it("groups consecutive work steps into one fold", () => {
    const turns = [
      turn({ turn_index: 0, user_text: "hi" }),
      turn({ turn_index: 1, assistant_text: "[thinking]\na\n\n" }),
      turn({ turn_index: 2, tool_summaries: ["Read foo.ts"] }),
      turn({ turn_index: 3, assistant_text: "", tool_summaries: ["Run tests"] }),
      turn({
        turn_index: 4,
        assistant_text: "[thinking]\nb\n\n### Title\n- item",
      }),
    ];
    const items = buildChatItems(turns);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ kind: "turn", turn: { turn_index: 0 } });
    expect(items[1]).toMatchObject({
      kind: "work",
      turns: [
        { turn_index: 1 },
        { turn_index: 2 },
        { turn_index: 3 },
      ],
    });
    expect(items[2]).toMatchObject({ kind: "turn", turn: { turn_index: 4 } });
  });

  it("splits user bubble when work step carries user_text", () => {
    const turns = [
      turn({
        turn_index: 0,
        user_text: "问",
        assistant_text: "[thinking]\nx\n\n",
        timestamp: "2026-01-01T00:00:01Z",
      }),
      turn({
        turn_index: 1,
        assistant_text: "[thinking]\ny\n\n",
        timestamp: "2026-01-01T00:00:02Z",
      }),
      turn({
        turn_index: 2,
        assistant_text: "正式回复",
        timestamp: "2026-01-01T00:00:10Z",
      }),
    ];
    const items = buildChatItems(turns);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      kind: "turn",
      turn: { turn_index: 0, user_text: "问", assistant_text: undefined },
    });
    expect(items[1]).toMatchObject({ kind: "work", turns: [{ turn_index: 0 }, { turn_index: 1 }] });
    expect(items[1].kind === "work" && items[1].turns.every((t) => !t.user_text)).toBe(true);
  });

  it("labels work span from timestamps", () => {
    const turns = [
      turn({ turn_index: 0, timestamp: "2026-01-01T00:00:00Z" }),
      turn({ turn_index: 1, timestamp: "2026-01-01T00:01:00Z" }),
    ];
    expect(workSummaryLabel(turns)).toBe("工作了 1m");
  });
});