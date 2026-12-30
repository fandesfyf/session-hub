import type { InboundMessage, OutboundMessage } from "../bridge.js";
import { nextRequestId } from "../bridge.js";
import { buildFacetsFromSessions } from "../lib/facets.js";
import type {
  ProviderId,
  SessionAnchor,
  SessionChangesPayload,
  SessionId,
  SessionDetailMeta,
  SetupStatusPayload,
  UsageDashboardPayload,
} from "../types.js";

const MOCK_WORKSPACE = "/home/user/workspace/session-hub";

const MOCK_TOTAL = 4730;

const PROJECTS = [
  "/home/user/workspace/session-hub",
  "/home/user/workspace/feishu-ci-agent-miaoda",
  "/home/user/workspace/leju-robot-core",
] as const;

const TITLES = [
  "实现 Webview 离线 UI 与 CCAssist 风格会话列表",
  "修复 FTS5 trigram 中文搜索与增量索引",
  "轮臂运动学标定参数回归",
  "北通手柄按键映射与 debounce",
  "配置 shub serve daemon 健康检查",
  "MCP get_context 惰性历史安全边界",
  "Codex rate_limits 状态栏展示",
  "Apply/Undo diff 预览与冲突检测",
];

function buildMockSessions(): SessionAnchor[] {
  const out: SessionAnchor[] = [];
  let n = 0;
  const providers: ProviderId[] = ["cursor", "codex", "claude", "antigravity", "grok"];
  for (const cwd of PROJECTS) {
    for (let i = 0; i < 12; i++) {
      const provider = providers[n % providers.length];
      const id = `${provider}:mock-${n}` as SessionId;
      const hoursAgo = n === 0 && i === 0 ? 0.4 : n * 5 + i * 2;
      const models: Record<ProviderId, string[]> = {
        cursor: ["composer", "grok-4.7-high"],
        codex: ["gpt-5.3-codex", "gpt-6.1-sol"],
        claude: ["claude-sonnet-5-6", "deepseek-v4-pro"],
        antigravity: ["gemini-4-hydrogen"],
        grok: ["grok-4.7-high"],
      };
      const modelList = models[provider];
      out.push({
        session_id: id,
        provider,
        title: TITLES[n % TITLES.length],
        cwd,
        last_modified: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(),
        preview: "本地 mock 会话预览文本…",
        turn_count: 4 + (n % 20),
        model: modelList[n % modelList.length],
        estimated_cost_usd: Math.round((0.02 + (n % 10) * 0.03) * 100) / 100,
        pinned: n % 17 === 0,
      });
      n++;
    }
  }
  return out;
}

const mockSessions = buildMockSessions();
const MOCK_SESSION_ID = mockSessions[0].session_id;

const mockMeta: SessionDetailMeta = {
  cwd: MOCK_WORKSPACE,
  provider: "codex",
  startTime: new Date(Date.now() - 124 * 3_600_000).toISOString(),
  lastModified: new Date().toISOString(),
  totalTurns: 46,
  durationMs: 124 * 3_600_000 + 28 * 60_000,
};

const mockDetailTurns = [
  {
    turn_index: 0,
    user_text: "请按 CCAssist 截图重构会话列表与历史记录页",
    assistant_text: "已对齐紧凑工具栏、来源下拉与气泡布局。",
    model: "gpt-5.3-codex",
    timestamp: new Date(Date.now() - 3_600_000).toISOString(),
    tool_summaries: ["Read SessionsView.tsx", "Write SessionDetailView.tsx"],
  },
  {
    turn_index: 1,
    user_text: '```json\n{ "task": "ui-polish" }\n```',
    assistant_text: "- 用户消息右对齐气泡\n- 助手左对齐 Markdown\n- 工具调用单行折叠",
    model: "gpt-5.3-codex",
    timestamp: new Date().toISOString(),
    tool_summaries: ["pnpm build", "typecheck"],
  },
];

const mockChanges: SessionChangesPayload = {
  session_id: MOCK_SESSION_ID,
  format: "diff",
  files: [
    {
      file_path: "packages/vscode-ext/webview-ui/src/views/SessionsView.tsx",
      operation: "edit",
      additions: 120,
      deletions: 0,
      turn_index: 0,
      diff: `--- a/SessionsView.tsx
+++ b/SessionsView.tsx
@@ -0,0 +1,3 @@
+export function SessionsView() {
+  return null;
+}`,
    },
  ],
};

const mockSetupStatus: SetupStatusPayload = {
  versionInfo: {
    extension: {
      version: "0.1.4",
      buildDate: "2026-12-28 10:25",
      commit: "807425f8",
    },
    daemon: {
      version: "0.1.4",
      buildDate: "2026-12-28 10:25",
      commit: "807425f8",
    },
    daemonConnected: true,
    mismatch: false,
  },
  cursor: {
    mcpInstalled: true,
    mcpPath: "~/.cursor/mcp.json",
    skillInstalled: false,
    skillPath: "~/.cursor/skills/session-hub/SKILL.md",
  },
  claude: {
    mcpInstalled: false,
    mcpPath: "~/.claude/settings.json",
    skillInstalled: true,
    skillPath: "~/.claude/skills/session-hub/SKILL.md",
  },
  codex: {
    mcpInstalled: true,
    mcpPath: "~/.codex/config.toml",
    skillInstalled: true,
    skillPath: "~/.codex/skills/session-hub/SKILL.md",
  },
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
  by_provider: {
    cursor: { tokens: 95_000, cost_usd: 0.85, session_count: 14 },
    codex: { tokens: 180_000, cost_usd: 1.72, session_count: 22 },
    claude: { tokens: 24_000, cost_usd: 0.42, session_count: 8 },
    antigravity: { tokens: 8_000, cost_usd: 0.12, session_count: 3 },
    grok: { tokens: 5_000, cost_usd: 0.19, session_count: 2 },
  },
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
      reply({
        type: "ready",
        requestId: rid,
        daemonConnected: true,
        mode: "sidebar",
        locale:
          typeof navigator !== "undefined" && navigator.language
            ? navigator.language
            : "zh-CN",
      });
      reply({ type: "usage/dashboard", payloadJson: JSON.stringify(mockUsage) });
      break;
    case "sessions/list": {
      const limit = message.limit ?? 50;
      const slice = mockSessions.slice(0, Math.min(limit, mockSessions.length));
      reply({
        type: "sessions/list",
        requestId: rid,
        sessions: slice,
        possiblyStale: slice.length < MOCK_TOTAL,
        totalCount: MOCK_TOTAL,
        currentWorkspace: MOCK_WORKSPACE,
        facets: buildFacetsFromSessions(mockSessions, MOCK_TOTAL),
      });
      break;
    }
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
        sessions: sessions.slice(0, 20),
        hint: sessions.length === 0 ? "Quick 无命中，可尝试 Deep 模式" : undefined,
      });
      break;
    }
    case "search/preview": {
      const q = message.query.toLowerCase();
      const sessions = mockSessions.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          (s.preview?.toLowerCase().includes(q) ?? false),
      );
      reply({
        type: "search/preview-results",
        requestId: rid,
        query: message.query,
        sessions: sessions.slice(0, message.limit ?? 100),
      });
      break;
    }
    case "session/open": {
      const anchor = mockSessions.find((s) => s.session_id === message.sessionId);
      const meta: SessionDetailMeta = {
        ...mockMeta,
        provider: anchor?.provider ?? mockMeta.provider,
        cwd: anchor?.cwd ?? mockMeta.cwd,
        totalTurns: anchor?.turn_count ?? mockMeta.totalTurns,
      };
      reply({
        type: "session/detail",
        requestId: rid,
        sessionId: message.sessionId,
        title: anchor?.title ?? mockSessions[0].title,
        turnsJson: JSON.stringify(mockDetailTurns),
        metaJson: JSON.stringify(meta),
        truncated: false,
      });
      break;
    }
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
    case "agents/scan":
      reply({
        type: "agents/data",
        requestId: rid,
        payload: {
          skills: [],
          rules: [],
          mcp: [],
          scannedAt: new Date().toISOString(),
          workspaceFolders: [],
        },
      });
      break;
    case "setup/status":
      reply({ type: "setup/status", requestId: rid, status: { ...mockSetupStatus } });
      break;
    case "setup/install-mcp":
    case "setup/remove-mcp":
    case "setup/install-skill":
    case "setup/remove-skill":
    case "setup/install-all":
      reply({
        type: "setup/status",
        requestId: rid,
        status: {
          ...mockSetupStatus,
          cursor: { ...mockSetupStatus.cursor, mcpInstalled: true, skillInstalled: true },
        },
      });
      break;
    case "timeline/open":
      reply({
        type: "timeline/file",
        requestId: rid,
        fileQuery: message.file,
        sessions: mockSessions.slice(0, 6).map((s) => ({
          session_id: s.session_id,
          title: s.title,
          provider: s.provider,
          change_count: 1 + (s.turn_count ?? 0) % 5,
          last_modified: s.last_modified,
        })),
      });
      break;
    case "panel/open":
    case "apply/preview":
    case "meta":
    case "host/resume":
    case "host/export":
    case "host/archive":
      reply({
        type: "error",
        requestId: rid,
        message: `[mock] 已收到 ${message.type}`,
        code: "mock_only",
      });
      break;
    default:
      break;
  }
}