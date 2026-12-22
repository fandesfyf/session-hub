import type { InboundMessage, OutboundMessage } from "../bridge.js";
import { nextRequestId } from "../bridge.js";
import type {
  SessionAnchor,
  SessionChangesPayload,
  SessionDetailPayload,
  SessionId,
  UsageDashboardPayload,
} from "../types.js";

const MOCK_SESSION_ID = "codex:mock-session-001" as SessionId;

const mockSessions: SessionAnchor[] = [
  {
    session_id: MOCK_SESSION_ID,
    provider: "codex",
    title: "实现 session-hub Webview UI",
    cwd: "/home/user/workspace/session-hub",
    last_modified: new Date().toISOString(),
    preview: "配置 React + Vite 离线构建",
    turn_count: 4,
    model: "gpt-5.3-codex",
  },
  {
    session_id: "cursor:mock-002" as SessionId,
    provider: "cursor",
    title: "修复索引增量刷新",
    cwd: "/home/user/workspace/session-hub",
    last_modified: new Date(Date.now() - 86_400_000).toISOString(),
    preview: "FTS5 trigram 中文搜索",
    turn_count: 12,
    model: "composer",
  },
];

const mockDetail: SessionDetailPayload = {
  session_id: MOCK_SESSION_ID,
  title: "实现 session-hub Webview UI",
  turns: [
    {
      turn_index: 0,
      user_text: "请搭建 **React + Vite** 离线 webview，禁止 CDN。\n\n```ts\nconst base = './';\n```",
      assistant_text: "已配置 `base: './'`，资源打进 `dist/`。",
      model: "gpt-5.3-codex",
      input_tokens: 1200,
      output_tokens: 400,
      context_window: 128000,
      context_used_tokens: 8000,
      timestamp: new Date().toISOString(),
      tool_summaries: ["Read package.json", "Write vite.config.ts"],
    },
    {
      turn_index: 1,
      user_text: "加上全文搜索视图",
      assistant_text: "SearchView 支持 Quick / Deep 与高亮。",
      model: "gpt-5.3-codex",
      input_tokens: 2000,
      output_tokens: 600,
      context_window: 128000,
      context_used_tokens: 12000,
      timestamp: new Date().toISOString(),
    },
  ],
};

const mockChanges: SessionChangesPayload = {
  session_id: MOCK_SESSION_ID,
  format: "diff",
  files: [
    {
      file_path: "packages/vscode-ext/webview-ui/src/App.tsx",
      operation: "edit",
      additions: 42,
      deletions: 3,
      turn_index: 0,
      diff: `--- a/packages/vscode-ext/webview-ui/src/App.tsx
+++ b/packages/vscode-ext/webview-ui/src/App.tsx
@@ -1,3 +1,5 @@
 import React from "react";
+import { Nav } from "./components/Nav";
+
 export function App() {
-  return <div>placeholder</div>;
+  return <div><Nav /></div>;
 }`,
    },
  ],
};

const mockUsage: UsageDashboardPayload = {
  buckets: [
    {
      key: "gpt-5.3-codex",
      input_tokens: 120_000,
      output_tokens: 45_000,
      cache_read_tokens: 30_000,
      cache_creation_tokens: 5_000,
      estimated_cost_usd: 2.4,
      session_count: 18,
    },
    {
      key: "composer",
      input_tokens: 80_000,
      output_tokens: 22_000,
      cache_read_tokens: 10_000,
      cache_creation_tokens: 0,
      estimated_cost_usd: 0.9,
      session_count: 12,
    },
  ],
  quota_snapshots: [
    {
      provider: "codex",
      recorded_at: new Date().toISOString(),
      used_pct: 62,
      resets_at: new Date(Date.now() + 3_600_000 * 5).toISOString(),
      raw_json: JSON.stringify({ rate_limits: { primary: { used_percent: 62 } } }),
    },
  ],
  totals: { session_count: 30, total_tokens: 312_000, estimated_cost_usd: 3.3 },
  activity_by_day: buildActivityDays(),
};

function buildActivityDays(): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < 90; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    out[key] = Math.floor(Math.random() * 8);
  }
  return out;
}

export function handleMockMessage(
  message: OutboundMessage,
  reply: (m: InboundMessage) => void,
): void {
  const rid = message.requestId ?? nextRequestId();

  switch (message.type) {
    case "init":
      reply({ type: "ready", requestId: rid, daemonConnected: true });
      reply({ type: "usage/dashboard", payloadJson: JSON.stringify(mockUsage) });
      break;
    case "sessions/list":
      reply({ type: "sessions/list", requestId: rid, sessions: mockSessions, possiblyStale: false });
      break;
    case "search": {
      const q = message.query.toLowerCase();
      const sessions = mockSessions.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          (s.preview?.toLowerCase().includes(q) ?? false),
      );
      reply({
        type: "search/results",
        requestId: rid,
        query: message.query,
        mode: message.mode ?? "quick",
        sessions,
        hint: sessions.length === 0 ? "Quick 无命中，可尝试 Deep 模式" : undefined,
      });
      break;
    }
    case "session/open":
      reply({
        type: "session/detail",
        requestId: rid,
        sessionId: message.sessionId,
        title: mockDetail.title,
        turnsJson: JSON.stringify(mockDetail.turns),
        truncated: false,
      });
      break;
    case "changes/load":
      reply({
        type: "changes/detail",
        requestId: rid,
        sessionId: message.sessionId,
        payloadJson: JSON.stringify({ ...mockChanges, session_id: message.sessionId }),
      });
      break;
    case "usage/fetch":
      reply({ type: "usage/dashboard", requestId: rid, payloadJson: JSON.stringify(mockUsage) });
      break;
    case "apply/preview":
    case "meta":
    case "timeline/open":
    case "host/resume":
    case "host/export":
    case "host/archive":
      reply({
        type: "error",
        requestId: rid,
        message: `[mock] 已收到 ${message.type}，请在 VS Code 宿主中实现`,
        code: "mock_only",
      });
      break;
    default:
      break;
  }
}