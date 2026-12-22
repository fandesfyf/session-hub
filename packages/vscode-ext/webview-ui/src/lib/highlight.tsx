import React from "react";

export function HighlightText({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const q = query.trim();
  const lower = text.toLowerCase();
  const ql = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let start = 0;
  let key = 0;
  let idx = lower.indexOf(ql, start);
  while (idx !== -1) {
    if (idx > start) {
      parts.push(<span key={key++}>{text.slice(start, idx)}</span>);
    }
    parts.push(
      <mark key={key++} className="search-hit">
        {text.slice(idx, idx + q.length)}
      </mark>,
    );
    start = idx + q.length;
    idx = lower.indexOf(ql, start);
  }
  if (start < text.length) {
    parts.push(<span key={key++}>{text.slice(start)}</span>);
  }
  return <>{parts}</>;
}