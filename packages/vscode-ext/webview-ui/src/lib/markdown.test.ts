import { describe, expect, it } from "vitest";
import { parseBlocks } from "./markdown.js";

describe("parseBlocks", () => {
  it("parses Cursor citation fences without hanging", () => {
    const blocks = parseBlocks("```83:88:debian/leju-control.install\nfoo\n```");
    expect(blocks).toEqual([
      { kind: "code", lang: "83:88:debian/leju-control.install", code: "foo" },
    ]);
  });

  it("parses c++ fenced code", () => {
    const blocks = parseBlocks("```c++\nint main() {}\n```");
    expect(blocks).toEqual([{ kind: "code", lang: "c++", code: "int main() {}" }]);
  });

  it("treats unclosed fence at EOF as code block", () => {
    const blocks = parseBlocks("```something:else\nline one\nline two");
    expect(blocks).toEqual([
      { kind: "code", lang: "something:else", code: "line one\nline two" },
    ]);
  });

  it("always terminates on a lone citation fence line", () => {
    const src = "```83:88:debian/leju-control.install\nrest";
    const blocks = parseBlocks(src);
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.some((b) => b.kind === "code" || b.kind === "p")).toBe(true);
  });
});