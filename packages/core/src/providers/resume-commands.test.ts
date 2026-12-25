import { describe, expect, it } from "vitest";
import {
  buildAntigravityResumeCommand,
  buildCursorResumeCommand,
} from "./resume-commands.js";

describe("resume-commands", () => {
  it("builds agy --resume with conversation id", () => {
    expect(buildAntigravityResumeCommand("20add86b-1319-449d-a01c-d75eeb058411")).toBe(
      "agy --resume 20add86b-1319-449d-a01c-d75eeb058411",
    );
  });

  it("quotes unsafe antigravity ids", () => {
    expect(buildAntigravityResumeCommand("id with space")).toBe(
      "agy --resume 'id with space'",
    );
  });

  it("cursor resume unchanged", () => {
    expect(buildCursorResumeCommand("abc")).toBe("agent --resume abc");
  });
});