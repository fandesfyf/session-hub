import React from "react";

/** Escape HTML — no raw HTML pass-through. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export type ListItem = { content: string; nested?: ListBlock };
export type ListBlock = { ordered: boolean; items: ListItem[] };

export type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "code"; lang: string; code: string }
  | { kind: "ul" | "ol"; items: ListItem[] }
  | { kind: "h"; level: number; text: string }
  | { kind: "hr" }
  | { kind: "blockquote"; lines: string[] };

function isParagraphStop(line: string): boolean {
  const t = line.trim();
  if (t === "") return true;
  if (line.startsWith("```")) return true;
  if (/^#{1,6}\s+/.test(line)) return true;
  if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(t)) return true;
  if (/^>\s?/.test(line)) return true;
  if (/^(\s*)([-*]|\d+\.)\s+/.test(line)) return true;
  return false;
}

function parseListBlock(
  lines: string[],
  i: number,
): { ordered: boolean; items: ListItem[]; next: number } | null {
  const m0 = lines[i]?.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
  if (!m0) return null;
  const baseIndent = m0[1].length;
  const ordered = /\d+\./.test(m0[2]);
  const items: ListItem[] = [];
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") break;
    const m = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
    if (!m) break;
    const indent = m[1].length;
    if (indent < baseIndent) break;
    if (indent > baseIndent) break;
    const item: ListItem = { content: m[3] };
    i++;
    if (i < lines.length) {
      const peek = lines[i].match(/^(\s*)([-*]|\d+\.)\s+/);
      if (peek && peek[1].length > baseIndent) {
        const nested = parseListBlock(lines, i);
        if (nested) {
          item.nested = nested;
          i = nested.next;
        }
      }
    }
    items.push(item);
  }
  return { ordered, items, next: i };
}

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^```(.*)$/);
    if (fence) {
      const lang = (fence[1] ?? "").trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push({ kind: "code", lang, code: codeLines.join("\n") });
      i++;
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      blocks.push({ kind: "h", level: heading[1].length, text: heading[2].trim() });
      i++;
      continue;
    }
    if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(line.trim())) {
      blocks.push({ kind: "hr" });
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const qLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        qLines.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ kind: "blockquote", lines: qLines });
      continue;
    }
    const list = parseListBlock(lines, i);
    if (list) {
      blocks.push({ kind: list.ordered ? "ol" : "ul", items: list.items });
      i = list.next;
      continue;
    }
    if (line.trim() === "") {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && !isParagraphStop(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    if (para.length > 0) {
      blocks.push({ kind: "p", lines: para });
    }
  }
  return blocks;
}

function linkProps(url: string): { href: string; external: boolean } | null {
  const t = url.trim();
  if (/^(javascript:|data:text\/html)/i.test(t)) return null;
  if (/^https?:\/\//i.test(t)) return { href: t, external: true };
  if (t.startsWith("/") && !t.startsWith("//")) return { href: t, external: false };
  return null;
}

function inlineMarkdown(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re =
    /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\(([^)]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      parts.push(<span key={key++}>{text.slice(last, m.index)}</span>);
    }
    const token = m[0];
    if (token.startsWith("`")) {
      parts.push(
        <code key={key++} className="inline-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("**")) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*")) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else if (m[2] && m[3]) {
      const parsed = linkProps(m[3]);
      if (parsed) {
        parts.push(
          <a
            key={key++}
            href={parsed.href}
            className="md-link"
            {...(parsed.external
              ? { target: "_blank", rel: "noopener noreferrer" }
              : {})}
          >
            {m[2]}
          </a>,
        );
      } else {
        parts.push(
          <code key={key++} className="inline-code">
            {m[2]}
          </code>,
        );
      }
    }
    last = m.index + token.length;
  }
  if (last < text.length) {
    parts.push(<span key={key++}>{text.slice(last)}</span>);
  }
  return parts;
}

function renderListItems(items: ListItem[]): React.ReactNode {
  return items.map((item, i) => (
    <li key={i}>
      {inlineMarkdown(item.content)}
      {item.nested ? (
        item.nested.ordered ? (
          <ol>{renderListItems(item.nested.items)}</ol>
        ) : (
          <ul>{renderListItems(item.nested.items)}</ul>
        )
      ) : null}
    </li>
  ));
}

function headingTag(level: number, text: string, key: number): React.ReactNode {
  const children = inlineMarkdown(text);
  if (level === 1) return <h1 key={key}>{children}</h1>;
  if (level === 2) return <h2 key={key}>{children}</h2>;
  if (level === 3) return <h3 key={key}>{children}</h3>;
  if (level === 4) return <h4 key={key}>{children}</h4>;
  if (level === 5) return <h5 key={key}>{children}</h5>;
  return <h6 key={key}>{children}</h6>;
}

export function Markdown({ source }: { source: string }) {
  const blocks = parseBlocks(source);
  return (
    <div className="markdown">
      {blocks.map((b, idx) => {
        if (b.kind === "code") {
          return (
            <pre key={idx} className={`code-block lang-${b.lang || "plain"}`}>
              <code>{escapeHtml(b.code)}</code>
            </pre>
          );
        }
        if (b.kind === "h") {
          return headingTag(b.level, b.text, idx);
        }
        if (b.kind === "hr") {
          return <hr key={idx} className="md-hr" />;
        }
        if (b.kind === "blockquote") {
          return (
            <blockquote key={idx} className="md-blockquote">
              {b.lines.map((line, li) => (
                <p key={li}>{inlineMarkdown(line)}</p>
              ))}
            </blockquote>
          );
        }
        if (b.kind === "ul") {
          return <ul key={idx}>{renderListItems(b.items)}</ul>;
        }
        if (b.kind === "ol") {
          return <ol key={idx}>{renderListItems(b.items)}</ol>;
        }
        if (b.kind === "p") {
          return (
            <p key={idx}>
              {b.lines.map((line, li) => (
                <React.Fragment key={li}>
                  {li > 0 ? <br /> : null}
                  {inlineMarkdown(line)}
                </React.Fragment>
              ))}
            </p>
          );
        }
        return null;
      })}
    </div>
  );
}