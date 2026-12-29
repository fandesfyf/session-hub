import React from "react";

/** Escape HTML — no raw HTML pass-through. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Normalize fullwidth grave accent to ASCII backtick (common in pasted Chinese docs). */
function normalizeBackticks(text: string): string {
  return text.replace(/\uFF40/g, "`");
}

export type ListItem = { content: string; extra?: string; nested?: ListBlock };
export type ListBlock = { ordered: boolean; items: ListItem[] };

export type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "code"; lang: string; code: string }
  | { kind: "ul" | "ol"; items: ListItem[] }
  | { kind: "h"; level: number; text: string }
  | { kind: "hr" }
  | { kind: "blockquote"; lines: string[] };

function dedentBlock(lines: string[]): string {
  const nonEmpty = lines.filter((l) => l.trim() !== "");
  if (nonEmpty.length === 0) return lines.join("\n");
  const minIndent = Math.min(
    ...nonEmpty.map((l) => (l.match(/^(\s*)/)?.[1] ?? "").length),
  );
  return lines
    .map((l) => (l.trim() === "" ? "" : l.slice(Math.min(minIndent, l.length))))
    .join("\n");
}

function isParagraphStop(line: string): boolean {
  const t = line.trim();
  if (t === "") return true;
  if (/^\s*```/.test(line)) return true;
  if (/^#{1,6}\s+/.test(line)) return true;
  if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(t)) return true;
  if (/^>\s?/.test(line)) return true;
  if (/^(\s*)([-*]|\d+\.)\s+/.test(line)) return true;
  return false;
}

function lineIndent(line: string): number {
  return (line.match(/^(\s*)/)?.[1] ?? "").length;
}

function parseFenceAt(
  lines: string[],
  i: number,
): { lang: string; code: string; next: number } | null {
  const m = lines[i]?.match(/^(\s*)```(.*)$/);
  if (!m) return null;
  const lang = (m[2] ?? "").trim();
  const codeLines: string[] = [];
  let j = i + 1;
  while (j < lines.length) {
    const close = lines[j].match(/^(\s*)```\s*$/);
    if (close) {
      return { lang, code: codeLines.join("\n"), next: j + 1 };
    }
    codeLines.push(lines[j]);
    j++;
  }
  return { lang, code: codeLines.join("\n"), next: j };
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
    const bodyLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (cur.trim() === "") {
        let j = i + 1;
        while (j < lines.length && lines[j].trim() === "") j++;
        if (j >= lines.length) {
          i = j;
          break;
        }
        const next = lines[j];
        const nm = next.match(/^(\s*)([-*]|\d+\.)\s+/);
        if (nm && nm[1].length <= baseIndent) break;
        bodyLines.push("");
        i++;
        continue;
      }
      const nm = cur.match(/^(\s*)([-*]|\d+\.)\s+/);
      if (nm && nm[1].length === baseIndent) break;
      if (nm && nm[1].length > baseIndent) {
        const nested = parseListBlock(lines, i);
        if (nested) {
          item.nested = nested;
          i = nested.next;
        }
        break;
      }
      const ws = lineIndent(cur);
      if (ws > baseIndent) {
        bodyLines.push(cur);
        i++;
        continue;
      }
      if (cur.startsWith("```")) break;
      if (/^>\s?/.test(cur)) {
        bodyLines.push(cur);
        i++;
        continue;
      }
      break;
    }
    if (bodyLines.length > 0) {
      item.extra = dedentBlock(bodyLines);
    }
    items.push(item);
  }
  return { ordered, items, next: i };
}

export function parseBlocks(src: string): Block[] {
  const lines = normalizeBackticks(src).replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = parseFenceAt(lines, i);
    if (fence && line.match(/^(\s*)```/)?.[1] === "") {
      blocks.push({ kind: "code", lang: fence.lang, code: fence.code });
      i = fence.next;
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
    } else {
      i++;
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
  const normalized = normalizeBackticks(text);
  const parts: React.ReactNode[] = [];
  const re =
    /(`(?:[^`\n]|``)+?`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\(([^)]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(normalized)) !== null) {
    if (m.index > last) {
      parts.push(<span key={key++}>{normalized.slice(last, m.index)}</span>);
    }
    const token = m[0];
    if (token.startsWith("`")) {
      const inner = token.slice(1, -1).replace(/``/g, "`");
      parts.push(
        <code key={key++} className="inline-code">
          {inner}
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
  if (last < normalized.length) {
    parts.push(<span key={key++}>{normalized.slice(last)}</span>);
  }
  return parts;
}

function BlockNodes({
  blocks,
  keyPrefix,
}: {
  blocks: Block[];
  keyPrefix: string;
}): React.ReactNode {
  let olContinue = 1;
  return blocks.map((b, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (b.kind === "code") {
      return (
        <pre key={key} className={`code-block lang-${b.lang || "plain"}`}>
          <code>{escapeHtml(b.code)}</code>
        </pre>
      );
    }
    if (b.kind === "h") {
      olContinue = 1;
      return headingTag(b.level, b.text, key);
    }
    if (b.kind === "hr") {
      olContinue = 1;
      return <hr key={key} className="md-hr" />;
    }
    if (b.kind === "blockquote") {
      return (
        <blockquote key={key} className="md-blockquote">
          {b.lines.map((line, li) => (
            <p key={li}>{inlineMarkdown(line)}</p>
          ))}
        </blockquote>
      );
    }
    if (b.kind === "ul") {
      olContinue = 1;
      return <ul key={key}>{renderListItems(b.items, `${key}-ul`)}</ul>;
    }
    if (b.kind === "ol") {
      const start = olContinue;
      olContinue += b.items.length;
      return (
        <ol key={key} start={start > 1 ? start : undefined}>
          {renderListItems(b.items, `${key}-ol`)}
        </ol>
      );
    }
    if (b.kind === "p") {
      return (
        <p key={key}>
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
  });
}

function renderListItems(items: ListItem[], keyPrefix: string): React.ReactNode {
  return items.map((item, i) => (
    <li key={`${keyPrefix}-${i}`}>
      {inlineMarkdown(item.content)}
      {item.extra ? (
        <BlockNodes blocks={parseBlocks(item.extra)} keyPrefix={`${keyPrefix}-${i}-x`} />
      ) : null}
      {item.nested ? (
        item.nested.ordered ? (
          <ol>{renderListItems(item.nested.items, `${keyPrefix}-${i}-n`)}</ol>
        ) : (
          <ul>{renderListItems(item.nested.items, `${keyPrefix}-${i}-n`)}</ul>
        )
      ) : null}
    </li>
  ));
}

function headingTag(level: number, text: string, key: React.Key): React.ReactNode {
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
      <BlockNodes blocks={blocks} keyPrefix="root" />
    </div>
  );
}