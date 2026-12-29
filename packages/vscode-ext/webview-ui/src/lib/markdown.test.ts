import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown, parseBlocks } from "./markdown.js";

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

  it("parses h3 and nested lists without blank line after thinking-like prefix", () => {
    const src = `[thinking] done\n### 一、代码仓库管理群近期消息
- 你询问企微对接进展
  - 子项嵌套列表
  - **粗体**与 \`oc_d5aa\` 行内代码`;
    const blocks = parseBlocks(src.split("\n").slice(1).join("\n"));
    expect(blocks.some((b) => b.kind === "h" && b.level === 3)).toBe(true);
    const ul = blocks.find((b) => b.kind === "ul");
    expect(ul && ul.kind === "ul" && ul.items[0]?.nested?.items.length).toBe(2);
  });
});

describe("Markdown render", () => {
  const fig2Sample = `### 一、代码仓库管理群近期消息
- 你询问企微对接进展
  - 子项 A
  - 子项 B
**日期** \`kuavo_ros_application\``;

  it("renders headings and nested lists without raw markdown markers", () => {
    const html = renderToStaticMarkup(createElement(Markdown, { source: fig2Sample }));
    expect(html).toContain("<h3>");
    expect(html).toContain("一、代码仓库管理群近期消息");
    expect(html).not.toContain("### ");
    expect(html).toMatch(/<ul><li>[\s\S]*<ul><li>[\s\S]*子项 A/);
    expect(html).not.toMatch(/>\s*-\s+你询问/);
    expect(html).toContain("<strong>日期</strong>");
    expect(html).toContain('class="inline-code"');
    expect(html).toContain("kuavo_ros_application");
  });

  it("renders indented code and blockquote inside ordered list with continuous numbering", () => {
    const src = `1. 操作步骤

1. 停止硬件、运控及 Manager 服务：
   \`\`\`bash
   sudo systemctl stop leju-robot-manager.service
   \`\`\`
   > 备注：需要先停服务

1. 启动标定工具

2. 按\`Shift + Z\`（大写 Z）
3. 按\`w\`（小写 w）`;
    const html = renderToStaticMarkup(createElement(Markdown, { source: src }));
    expect(html).toMatch(/<pre[^>]*class="[^"]*code-block/);
    expect(html).toContain("sudo systemctl stop leju-robot-manager.service");
    expect(html).not.toContain("```bash");
    expect(html).toContain("<blockquote");
    expect(html).not.toMatch(/> 备注：/);
    expect(html).toContain("Shift + Z");
    expect(html).not.toMatch(/按`/);
    expect(html).toMatch(/<ol[^>]*start="4"/);
  });
});