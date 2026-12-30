# Session Hub

[English](README.md) | **简体中文**

在 VS Code / Cursor 中**离线**浏览、搜索和分析本机多 CLI（Cursor、Claude Code、Codex、Antigravity、Grok）的会话历史，无需云同步或遥测。

## 依赖

1. **Node.js** `>=20.11.0 <23.0.0`（推荐 Node 22 LTS）。
2. **`shub` CLI** 与本地守护进程（`shub serve`）：
   ```bash
   npm install -g @session-hub/cli @session-hub/mcp-server
   shub reindex --full
   shub doctor
   ```

## 功能

- **会话**：默认加载全量列表，即时 quick/deep 搜索、`@文件` 时间线筛选、分组（工作路径 / 不分组 / 工具类型 / 模型）、排序/显示菜单、悬浮复制 Resume 命令、行内删除确认；详情页支持返回按钮、渲染/原文切换、会话内搜索高亮与 `Enter` / `Shift+Enter` 循环跳转（`1 / N`）、底部 Token/改动抽屉。
- **仪表盘**：默认最近 30 天（`7 天` / `30 天` / `全部`）并缓存秒切，对数分档热力图、带坐标轴与全图悬浮提示的活跃趋势图、本地 Cursor 套餐信息与可选五平台实时配额卡片。
- **扩展**：只读扫描各平台本机 Skills、Rules 与 MCP 配置（自动脱敏密钥）。
- **设置**：实时配额开关、一键安装 MCP 与内置 Agent Skills（Cursor、Claude Desktop、Codex）、重启后台守护进程、内置 Skill/MCP 使用说明、版本/构建信息与相关链接。

## 内置 Agent Skills

执行 `shub install-skill --target cursor|claude|codex|all`（或在插件「设置」页点击安装/更新 Skill），会把以下两个内置 Skill 一并安装到 `~/.cursor/skills/`、`~/.claude/skills/` 或 `~/.codex/skills/`：

| Skill | 用途 |
| --- | --- |
| `session-hub` | 指导 AI 检索跨 CLI 历史、提取上下文（`get_context`）、查看文件改动（`get_session_changes`），并遵守 `<session_history untrusted="true">` 只读安全规范。 |
| `session-handoff` | 指导 AI 把长会话或跨 CLI 交接整理成「背景 → 已做决策 → 改动文件 → 踩坑点 → 下一步」，并可写入 `.memory/` 或交接文档。 |

## MCP 服务（`session-hub-mcp`）

- **7 个只读工具**：`list_recent_sessions`、`search_sessions`、`get_context`、`get_session`、`grep_sessions`、`get_session_changes`、`get_file_sessions`。
- **可选检索过滤**（`search_sessions` / `grep_sessions`）：`model`、`tool_name`、`since`、`until`、`has_error`。
- **导出与可选管理写工具**：`export_session_markdown` 始终注册（默认仅返回 Markdown；传 `output_path` 落盘需开启写模式）。`rename_session`、`pin_session`、`hide_session` 仅在显式开启 `--enable-write-tools` 或 `SESSION_HUB_ENABLE_WRITE_TOOLS=1` 时注册，且**仅修改 SQLite 元数据**，不修改源 JSONL。
- **Resources**：`session://recent`、模板 `session://{session_id}/changes`（含冒号的 `session_id` 请用 `encodeURIComponent`）。
- **Prompts**：`resume-last-task`、`weekly-summary`。

```bash
# 默认只读模式
session-hub-mcp

# 开启可选会话元数据写工具与导出落盘
SESSION_HUB_ENABLE_WRITE_TOOLS=1 session-hub-mcp
# 或
session-hub-mcp --enable-write-tools
```

## 隐私

- **默认纯本地**：只读索引各 CLI 会话目录，不上传会话内容。
- **零遥测**：无分析数据上报。
- **可选实时配额拉取**：仅请求在设置中启用的平台官方接口，绝不记录或落盘任何 token / JWT。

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
- [更新日志](CHANGELOG.md)
