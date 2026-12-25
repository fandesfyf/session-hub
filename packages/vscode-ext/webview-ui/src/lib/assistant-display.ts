/** Split Antigravity-style `[thinking]\\n…` prefix from visible assistant body. */
export function splitAssistantThinking(text: string): {
  thinking?: string;
  body: string;
} {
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