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
});