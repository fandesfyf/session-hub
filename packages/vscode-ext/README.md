# Session Hub — VS Code Extension

**English** · **中文**

## English

Browse, search, and analyze **local** AI coding sessions from Cursor, Claude Code, Codex, Antigravity, and Grok — without cloud sync or telemetry.

### Requirements

1. **Node.js** `>=20.11.0 <23.0.0` (22 LTS recommended).
2. **`shub` CLI** and the **`shub serve`** loopback daemon (indexes SQLite on disk).
   - From this repo: `pnpm build` then use `packages/cli/bin/shub`, or install globally: `npm i -g @session-hub/cli`.
   - Run `shub doctor` after first `shub reindex --full`.

### Features

- Activity Bar **Sessions** webview: quick/deep search, sort/display menu, session detail with changed-files bar.
- **Dashboard**: 7d / 30d / all usage, heatmap, optional live quotas (Cursor, Claude, Codex, Antigravity, Grok).
- **Agents**: read-only scan of Skills, Rules, MCP configs (secrets redacted).
- **Settings**: install MCP + bundled Agent Skill for Cursor, Claude Desktop, Codex.

### Privacy

- **Offline by default**: indexing reads your local CLI session directories only (read-only).
- **No telemetry** from this extension; quota fetch only calls provider APIs you enable in settings.
- Session text shown in the UI stays on your machine.

### Configuration

- `sessionHub.shubPath` — path to `shub` if not on `PATH`.
- `sessionHub.quotaFetch.*` — per-provider live quota pull on the dashboard.

Documentation: [github.com/fandesfyf/session-hub](https://github.com/fandesfyf/session-hub)

---

## 中文

在 VS Code / Cursor 中**离线**浏览、搜索、分析本机多 CLI（Cursor、Claude Code、Codex、Antigravity、Grok）的会话历史，无需云同步或遥测。

### 依赖

1. **Node.js** `>=20.11.0 <23.0.0`（推荐 22 LTS）。
2. **`shub` 命令**与 **`shub serve`** 本地守护进程（负责 SQLite 索引）。
   - 源码构建后使用 `packages/cli/bin/shub`，或 `npm i -g @session-hub/cli`。
   - 首次 `shub reindex --full` 后建议执行 `shub doctor`。

### 功能

- 侧栏 **会话** Webview：quick/deep 搜索、排序/显示菜单、详情页与改动文件条。
- **仪表板**：7 天 / 30 天 / 全部用量、热力图、可选五平台实时配额。
- **代理**：只读扫描 Skills、Rules、MCP（密钥脱敏）。
- **设置**：一键安装 MCP 与配套 Agent Skill。

### 隐私

- **默认纯本地**：只读索引各 CLI 会话目录，不上传会话内容。
- **无扩展遥测**；仅在设置中开启时对指定平台请求官方用量接口。
- 界面展示的会话数据均保留在本机。

### 配置

- `sessionHub.shubPath` — `shub` 路径（未加入 PATH 时填写）。
- `sessionHub.quotaFetch.*` — 仪表盘实时配额开关。

完整文档：[github.com/fandesfyf/session-hub](https://github.com/fandesfyf/session-hub)