import type {
  NormalizedMessage,
  NormalizedSession,
  NormalizedTurn,
  SessionId,
} from "../types.js";

export interface ForkSessionResult {
  /** Suggested metadata for the forked session (does not mutate the source). */
  session: {
    sessionId: SessionId;
    provider: NormalizedSession["provider"];
    rawId: string;
    title: string;
    cwd?: string;
    projectPath?: string;
    startTime?: string;
    lastModified: string;
    parentSessionId: SessionId;
    forkedFromTurn: number;
  };
  /** New JSONL lines suitable for writing to a provider session file. */
  jsonlLines: string[];
  turns: NormalizedTurn[];
  messages: NormalizedMessage[];
}

export interface ForkSessionOptions {
  newRawId?: string;
  newTitle?: string;
  provider?: NormalizedSession["provider"];
  now?: string;
}

function collectTurns(
  messages: NormalizedMessage[],
  existingTurns?: NormalizedTurn[],
): NormalizedTurn[] {
  if (existingTurns && existingTurns.length > 0) {
    return existingTurns;
  }
  const turns: NormalizedTurn[] = [];
  let current: NormalizedTurn | null = null;
  let index = 0;
  for (const m of messages) {
    if (m.role === "user") {
      if (current) {
        turns.push(current);
      }
      current = { index: index++, user: m };
    } else if (m.role === "assistant" && current) {
      current.assistant = m;
      turns.push(current);
      current = null;
    }
  }
  if (current) {
    turns.push(current);
  }
  return turns;
}

/** Truncate conversation at `turnIndex` (inclusive) and produce a new session skeleton. */
export function forkSessionFromTurn(
  source: NormalizedSession,
  messages: NormalizedMessage[],
  turnIndex: number,
  options: ForkSessionOptions = {},
): ForkSessionResult {
  const turns = collectTurns(messages, source.turns);
  const clamped = Math.max(0, Math.min(turnIndex, turns.length - 1));
  const keptTurns = turns.slice(0, clamped + 1).map((t, i) => ({
    ...t,
    index: i,
  }));

  const keptMessages: NormalizedMessage[] = [];
  for (const t of keptTurns) {
    if (t.user) {
      keptMessages.push(t.user);
    }
    if (t.assistant) {
      keptMessages.push(t.assistant);
    }
  }

  const now = options.now ?? new Date().toISOString();
  const provider = options.provider ?? source.provider;
  const rawId =
    options.newRawId ?? `${source.rawId}-fork-${Date.now()}`;
  const sessionId = `${provider}:${rawId}` as SessionId;
  const title =
    options.newTitle ?? `${source.title} (fork @ turn ${clamped + 1})`;

  const metaLine = JSON.stringify({
    type: "session_fork",
    parent_session_id: source.sessionId,
    forked_from_turn: clamped,
    created_at: now,
    cwd: source.cwd,
    title,
  });

  const jsonlLines = [
    metaLine,
    ...keptMessages.map((m) =>
      JSON.stringify({
        type: "message",
        role: m.role,
        text: m.text,
        timestamp: m.timestamp,
        model: m.model,
      }),
    ),
  ];

  return {
    session: {
      sessionId,
      provider,
      rawId,
      title,
      cwd: source.cwd,
      projectPath: source.projectPath,
      startTime: source.startTime,
      lastModified: now,
      parentSessionId: source.sessionId,
      forkedFromTurn: clamped,
    },
    jsonlLines,
    turns: keptTurns,
    messages: keptMessages,
  };
}

/** Claude JSONL row shapes (minimal subset). */
interface ClaudeJsonlRow {
  type?: string;
  message?: {
    role?: string;
    content?: string | Array<{ type?: string; text?: string }>;
  };
  timestamp?: string;
  cwd?: string;
  gitBranch?: string;
  isSidechain?: boolean;
}

function claudeContentToText(
  content: ClaudeJsonlRow["message"],
): string {
  if (!content?.content) {
    return "";
  }
  if (typeof content.content === "string") {
    return content.content;
  }
  return content.content
    .map((c) => c.text ?? "")
    .filter(Boolean)
    .join("\n");
}

export function convertClaudeToCodex(
  session: NormalizedSession,
  messages: NormalizedMessage[],
): string[] {
  const lines: string[] = [];
  const now = new Date().toISOString();

  lines.push(
    JSON.stringify({
      type: "session_meta",
      payload: {
        session_id: session.rawId,
        cwd: session.cwd,
        git: session.gitBranches?.[0],
        title: session.title,
        converted_from: "claude",
        converted_at: now,
      },
    }),
  );

  let turn = 0;
  for (const m of messages) {
    const model = m.model ?? session.modelsUsed?.[0];
    lines.push(
      JSON.stringify({
        type: "turn_context",
        payload: { turn, model },
      }),
    );
    lines.push(
      JSON.stringify({
        type: "response_item",
        payload: {
          kind: "message",
          role: m.role,
          text: m.text,
          timestamp: m.timestamp ?? now,
        },
      }),
    );
    if (m.role === "assistant") {
      turn++;
    }
  }

  return lines;
}

export function parseClaudeJsonlLine(line: string): ClaudeJsonlRow | null {
  try {
    return JSON.parse(line) as ClaudeJsonlRow;
  } catch {
    return null;
  }
}

export function claudeJsonlToMessages(lines: string[]): NormalizedMessage[] {
  const messages: NormalizedMessage[] = [];
  let seq = 0;
  for (const line of lines) {
    const row = parseClaudeJsonlLine(line);
    if (!row || row.isSidechain || row.type === "api-request-blob") {
      continue;
    }
    const role = row.message?.role;
    if (role !== "user" && role !== "assistant") {
      continue;
    }
    const text = claudeContentToText(row.message);
    if (!text.trim()) {
      continue;
    }
    messages.push({
      seq: seq++,
      role,
      text,
      timestamp: row.timestamp,
    });
  }
  return messages;
}

export function convertCodexToClaude(
  session: NormalizedSession,
  messages: NormalizedMessage[],
): string[] {
  const lines: string[] = [];
  const now = new Date().toISOString();

  lines.push(
    JSON.stringify({
      type: "session_meta",
      cwd: session.cwd,
      gitBranch: session.gitBranches?.[0],
      sessionId: session.rawId,
      converted_from: "codex",
      converted_at: now,
    }),
  );

  for (const m of messages) {
    lines.push(
      JSON.stringify({
        type: "message",
        message: {
          role: m.role,
          content: [{ type: "text", text: m.text }],
        },
        timestamp: m.timestamp ?? now,
        model: m.model,
      }),
    );
  }

  return lines;
}

interface CodexJsonlRow {
  type?: string;
  payload?: Record<string, unknown>;
  timestamp?: string;
}

function codexContentToText(payload: Record<string, unknown>): string {
  if (typeof payload.text === "string") {
    return payload.text;
  }
  const content = payload.content;
  if (!Array.isArray(content)) {
    return "";
  }
  const parts: string[] = [];
  for (const item of content) {
    if (
      item &&
      typeof item === "object" &&
      "text" in item &&
      typeof (item as { text?: unknown }).text === "string"
    ) {
      parts.push((item as { text: string }).text);
    }
  }
  return parts.join("\n").trim();
}

function codexMessageRole(payload: Record<string, unknown>): "user" | "assistant" | null {
  if (payload.role === "user") {
    return "user";
  }
  if (payload.role === "assistant") {
    return "assistant";
  }
  return null;
}

export function codexJsonlToMessages(lines: string[]): NormalizedMessage[] {
  const messages: NormalizedMessage[] = [];
  let seq = 0;
  let lastModel: string | undefined;

  for (const line of lines) {
    let row: CodexJsonlRow;
    try {
      row = JSON.parse(line) as CodexJsonlRow;
    } catch {
      continue;
    }
    if (row.type === "turn_context" && row.payload) {
      const model = row.payload.model;
      if (typeof model === "string") {
        lastModel = model;
      }
      continue;
    }
    if (row.type === "response_item" && row.payload) {
      const payload = row.payload;
      const kind = payload.kind;
      const itemType = payload.type;
      const isMessage =
        kind === "message" ||
        itemType === "message" ||
        typeof payload.text === "string" ||
        Array.isArray(payload.content);
      if (!isMessage) {
        continue;
      }
      const role = codexMessageRole(payload);
      if (!role) {
        continue;
      }
      const text = codexContentToText(payload);
      if (!text) {
        continue;
      }
      messages.push({
        seq: seq++,
        role,
        text,
        model:
          typeof payload.model === "string" ? payload.model : lastModel,
        timestamp:
          typeof payload.timestamp === "string"
            ? payload.timestamp
            : typeof row.timestamp === "string"
              ? row.timestamp
              : undefined,
      });
    }
  }
  return messages;
}

export function convertClaudeJsonlLinesToCodexLines(
  claudeLines: string[],
  session: NormalizedSession,
): string[] {
  const messages = claudeJsonlToMessages(claudeLines);
  return convertClaudeToCodex(session, messages);
}

export function convertCodexJsonlLinesToClaudeLines(
  codexLines: string[],
  session: NormalizedSession,
): string[] {
  const messages = codexJsonlToMessages(codexLines);
  return convertCodexToClaude(session, messages);
}