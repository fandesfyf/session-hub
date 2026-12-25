import { describe, expect, it } from "vitest";
import { buildChatItems, isIntermediateTurn } from "./turn-display.js";
import type { SessionTurn } from "../types.js";

function turn(partial: Partial<SessionTurn> & { turn_index: number }): SessionTurn {
  return partial as SessionTurn;
}

describe("turn display grouping", () => {
  it("treats thinking-only assistant turns as intermediate", () => {
    expect(
      isIntermediateTurn(
        turn({
          turn_index: 1,
          assistant_text: "[thinking]\nplan a\n\n",
        }),
      ),
    ).toBe(true);
  });

  it("groups consecutive intermediate turns", () => {
    const turns = [
      turn({ turn_index: 0, user_text: "hi" }),
      turn({ turn_index: 1, assistant_text: "[thinking]\na\n\n" }),
      turn({ turn_index: 2, tool_summaries: ["Read foo.ts"] }),
      turn({
        turn_index: 3,
        assistant_text: "[thinking]\nb\n\n### Title\n- item",
      }),
    ];
    const items = buildChatItems(turns);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ kind: "turn", turn: { turn_index: 0 } });
    expect(items[1]).toMatchObject({
      kind: "work",
      turns: [{ turn_index: 1 }, { turn_index: 2 }],
    });
    expect(items[2]).toMatchObject({ kind: "turn", turn: { turn_index: 3 } });
  });
});