import { describe, expect, it } from "vitest";
import {
  buildAntigravityResumeCommand,
  buildCursorResumeCommand,
  shellQuote,
  wrapResumeWithCd,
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

  it("wrapResumeWithCd quotes paths with spaces", () => {
    const cwd = "/tmp/my project";
    expect(wrapResumeWithCd("agent --resume abc", cwd, "linux")).toBe(
      `cd ${shellQuote(cwd)} && agent --resume abc`,
    );
  });

  it("wrapResumeWithCd skips missing cwd and error comments", () => {
    expect(wrapResumeWithCd("agent --resume abc", "")).toBe("agent --resume abc");
    expect(wrapResumeWithCd("# Missing id", "/tmp")).toBe("# Missing id");
  });

  it("wrapResumeWithCd uses POSIX cd on linux and darwin", () => {
    const cwd = "/tmp/my project";
    const inner = "agent --resume abc";
    expect(wrapResumeWithCd(inner, cwd, "linux")).toBe(
      `cd ${shellQuote(cwd)} && ${inner}`,
    );
    expect(wrapResumeWithCd(inner, cwd, "darwin")).toBe(
      `cd ${shellQuote(cwd)} && ${inner}`,
    );
  });

  it("wrapResumeWithCd uses cmd cd /d on win32", () => {
    const cwd = String.raw`C:\Users\alice\my project`;
    const inner = "agent --resume abc";
    expect(wrapResumeWithCd(inner, cwd, "win32")).toBe(
      `cd /d "C:\\Users\\alice\\my project" && ${inner}`,
    );
  });
});