const CLOSED_THINKING_RE =
  /\[thinking\]\n?([\s\S]*?)\n?\[\/thinking\]/g;

/** Split Antigravity-style `[thinking]…[/thinking]` blocks from visible assistant body. */
export function splitAssistantThinking(text: string): {
  thinking?: string;
  body: string;
} {
  if (!/\[thinking\]/.test(text)) {
    return { body: text };
  }

  const closedChunks: string[] = [];
  for (const m of text.matchAll(CLOSED_THINKING_RE)) {
    const chunk = m[1]?.trim();
    if (chunk) closedChunks.push(chunk);
  }
  if (closedChunks.length > 0) {
    const body = text.replace(CLOSED_THINKING_RE, "").trim();
    const thinking = closedChunks.join("\n\n");
    return {
      thinking: thinking || undefined,
      body,
    };
  }

  const trimmed = text.trimStart();
  if (!trimmed.startsWith("[thinking]")) {
    return { body: text };
  }
  const afterTag = trimmed.slice("[thinking]".length).replace(/^\n/, "");
  const splitAt = afterTag.indexOf("\n\n");
  if (splitAt < 0) {
    return { thinking: afterTag.trim() || undefined, body: "" };
  }
  const thinking = afterTag.slice(0, splitAt).trim();
  const body = afterTag.slice(splitAt + 2);
  return {
    thinking: thinking || undefined,
    body,
  };
}