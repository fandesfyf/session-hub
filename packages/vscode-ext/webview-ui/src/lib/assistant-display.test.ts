import { describe, expect, it } from "vitest";
import { splitAssistantThinking } from "./assistant-display.js";

describe("splitAssistantThinking", () => {
  it("splits thinking prefix from body", () => {
    const { thinking, body } = splitAssistantThinking(
      "[thinking]\nPlan the doc.\n\nCommand exited with code 0.",
    );
    expect(thinking).toBe("Plan the doc.");
    expect(body).toBe("Command exited with code 0.");
  });

  it("keeps plain text when no tag", () => {
    const { thinking, body } = splitAssistantThinking("hello");
    expect(thinking).toBeUndefined();
    expect(body).toBe("hello");
  });

  it("merges multiple closed thinking blocks and preserves body", () => {
    const src = [
      "[thinking]",
      "line one",
      "",
      "line two",
      "[/thinking]",
      "",
      "[thinking]",
      "pass two",
      "[/thinking]",
      "",
      "### Title",
      "- bullet",
    ].join("\n");
    const { thinking, body } = splitAssistantThinking(src);
    expect(thinking).toBe("line one\n\nline two\n\npass two");
    expect(body).toContain("### Title");
    expect(body).not.toContain("[thinking]");
  });

  it("treats closed-only assistant text as thinking with empty body", () => {
    const src = "[thinking]\nonly plan\n\nmore plan\n[/thinking]";
    const { thinking, body } = splitAssistantThinking(src);
    expect(thinking).toBe("only plan\n\nmore plan");
    expect(body).toBe("");
  });
});