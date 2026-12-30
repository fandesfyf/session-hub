<p align="center">
  <img src="media/icon.png" alt="Session Hub" width="84" />
</p>

<h1 align="center">Session Hub</h1>

<p align="center">
  纯本地、离线、跨 CLI 的 AI 编码会话中心 — 支持 <strong>Cursor</strong>、<strong>Claude Code</strong>、<strong>Codex</strong>、<strong>Antigravity</strong> 与 <strong>Grok</strong>。
</p>

<p align="center">
  <a href="https://github.com/fandesfyf/session-hub/releases/latest"><img src="https://img.shields.io/github/v/release/fandesfyf/session-hub?style=flat-square" alt="Release" /></a>
  <a href="https://www.npmjs.com/package/@session-hub/cli"><img src="https://img.shields.io/npm/v/@session-hub/cli?label=npm&style=flat-square" alt="npm" /></a>
  <a href="https://github.com/fandesfyf/session-hub/stargazers"><img src="https://img.shields.io/github/stars/fandesfyf/session-hub?style=flat-square" alt="Stars" /></a>
  <a href="https://github.com/fandesfyf/session-hub/issues"><img src="https://img.shields.io/github/issues/fandesfyf/session-hub?style=flat-square" alt="Issues" /></a>
  <a href="https://github.com/fandesfyf/session-hub/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square" alt="License" /></a>
</p>

<p align="center">
  <a href="https://github.com/fandesfyf/session-hub/blob/main/packages/vscode-ext/README.md">English</a> · <strong>简体中文</strong> · <a href="https://fandesfyf.github.io/session-hub/zh/">在线文档</a> · <a href="https://github.com/fandesfyf/session-hub/releases/latest">发布页</a>
</p>

---

**Session Hub** 将本机多个 AI 编码 CLI 的会话历史统一索引到 SQLite 中，直接在 VS Code / Cursor 里浏览与秒搜——**无云同步**、**无遥测上报**、**无 7 天或 30 轮限制**。

## 核心功能

- **统一会话列表**：汇聚 Cursor、Claude Code、Codex、Antigravity、Grok 会话，支持按工作路径/工具/模型分组、多维排序、悬浮一键复制带 `cd` 的 Resume 命令。
- **富文本详情页**：支持「渲染」（Markdown + 思考折叠）与「原文」切换；会话内搜索高亮、`1 / N` 计数、`Enter` / `Shift+Enter` 循环跳转；底部 Token 与改动文件抽屉。
- **秒开用量仪表盘**：`7 天` / `30 天` / `全部` 缓存秒切，对数热力图、全图悬浮趋势图、本地 Cursor 套餐与可选五平台实时配额卡片。
- **扩展配置总览**：只读扫描各平台本机 Skills、Rules 与 MCP 配置（自动脱敏密钥）。
- **一键安装与独立开关**：在设置页按平台安装、更新、移除 **MCP**，并可展开独立开关启用/停用每个内置 **Skill**。
- **默认隐私安全**：严格只读源目录，索引数据默认存于 `~/.local/share/session-hub/`。

## 环境要求

- **Node.js**：`>=20.11.0 <23.0.0`（推荐 Node 22 LTS）
- **CLI 与 MCP**：全局安装后自动提供后台守护进程（`shub serve`）：

```bash
npm install -g @session-hub/cli @session-hub/mcp-server
```

## 快速上手

1. 执行首次只读索引与体检：
   ```bash
   shub reindex --full
   shub doctor
   ```
2. 点击左侧活动栏中的 **Session Hub** 图标。
3. 进入「**设置**」页，一键为 Cursor / Claude Desktop / Codex 安装 **MCP** 与 **Agent Skills**。
4. 更新插件或守护进程后，执行一次 **Reload Window**。

## 内置 Agent Skills

| Skill | 作用 |
| --- | --- |
| `session-hub` | 检索跨 CLI 历史、提取上下文（`get_context`）、查看改动（`get_session_changes`），遵守 `<session_history untrusted="true">` 安全隔离。 |
| `session-handoff` | 把长会话整理为「背景 → 决策 → 改动文件 → 踩坑点 → 下一步」，方便跨 CLI 交接或写入 `.memory/`。 |

可用 `shub install-skill --target cursor|claude|codex|all` 统一安装，或在插件「**设置 → MCP 与 Skill 安装**」下展开面板独立开关。

## MCP 服务（`session-hub-mcp`）

| 分类 | 名称 | 说明 |
| --- | --- | --- |
| **只读工具（7 个）** | `list_recent_sessions`、`search_sessions`、`get_context`、`get_session`、`grep_sessions`、`get_session_changes`、`get_file_sessions` | 默认开启；无时间窗口限制。 |
| **检索过滤** | `model`、`tool_name`、`since`、`until`、`has_error` | `search_sessions` 与 `grep_sessions` 的可选参数。 |
| **导出与管理写工具** | `export_session_markdown`、`rename_session`、`pin_session`、`hide_session` | 写操作需显式开启 `--enable-write-tools` 或 `SESSION_HUB_ENABLE_WRITE_TOOLS=1`（仅改 SQLite 元数据）。 |
| **Resources / Prompts** | `session://recent`、`session://{id}/changes`、`resume-last-task`、`weekly-summary` | 内置上下文资源与提示模板。 |

## 配置项

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `sessionHub.shubPath` | `""` | `shub` 路径（未加入 PATH 时填写） |
| `sessionHub.autoRefresh` | `true` | 是否定时刷新状态栏指标 |
| `sessionHub.backgroundIndex` | `true` | 空闲时后台增量索引 |
| `sessionHub.maxLoadRatio` | `0.75` | 1 分钟 `loadavg / CPU 核数` 超过该值时暂停 |
| `sessionHub.quotaFetch.*` | `true` | 仪表盘五平台实时配额开关 |

## 相关链接

- [在线文档站](https://fandesfyf.github.io/session-hub/zh/)
- [GitHub 仓库](https://github.com/fandesfyf/session-hub)
- [GitHub Releases](https://github.com/fandesfyf/session-hub/releases/latest)
- [问题反馈](https://github.com/fandesfyf/session-hub/issues)
- [更新日志](https://github.com/fandesfyf/session-hub/blob/main/CHANGELOG.md)
