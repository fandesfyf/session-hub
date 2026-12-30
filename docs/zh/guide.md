# 快速使用

`session-hub` 把多个 AI 编码工具的本地会话统一到本机 SQLite 索引中。下文是常用入口；完整步骤见 [安装与部署指南](/zh/install)。

## 安装 CLI 与 MCP

```bash
npm install -g @session-hub/cli @session-hub/mcp-server
shub reindex --full
shub doctor
shub install-mcp --target cursor
shub install-skill --target cursor
```

`shub install-mcp --target` 支持：`cursor`、`claude`、`codex`、`all`。

## VS Code / Cursor 插件

| 渠道 | 说明 |
| --- | --- |
| **GitHub Releases（当前推荐）** | [最新发布](https://github.com/fandesfyf/session-hub/releases/latest) 下载 `session-hub-*.vsix` |
| **npm** | CLI / MCP 见 `@session-hub/cli`；插件仍以 VSIX 分发 |
| **Open VSX** | 上架进行中，发布前请用 Releases |

```bash
code --install-extension session-hub-0.1.8.vsix --force
# 或
cursor --install-extension session-hub-0.1.8.vsix --force
```

若 IDE 进程找不到 `shub`，在设置里配置 `sessionHub.shubPath` 后 **Reload Window**。

## 常用命令

```bash
shub list --limit 10
shub search "关键词"
shub context --tool codex --which last
shub grep "MODULE_NOT_FOUND" --limit 5
shub timeline ./README.md
```

## 插件使用要点

- **会话列表**：支持按工作路径（默认）、不分组、工具类型、模型分组；悬浮条目可一键复制带 `cd` 的 Resume 命令。
- **会话详情**：右上角可切换「渲染」（Markdown + 思考折叠）与「原文」；会话内搜索支持高亮、`1 / N` 计数、`Enter` / `Shift+Enter` 循环跳转（命中折叠块会自动展开）。
- **仪表盘**：`7 天` / `30 天` / `全部` 切换带缓存秒开；活跃趋势图支持全图任意位置悬浮提示。
- **设置**：查看插件与守护进程版本号及构建 commit SHA8、一键重启后台守护进程、一键安装 MCP 与内置 Skills。

## 内置 Agent Skills 列表与用法

执行 `shub install-skill --target cursor|claude|codex|all` 会将包内**全部**内置 Skill 安装到 `~/.cursor/skills/`、`~/.claude/skills/` 或 `~/.codex/skills/`：

| Skill | 作用 | 常用触发说法 |
| --- | --- | --- |
| `session-hub` | 指导 AI 调用 MCP 查历史、恢复上下文、追踪文件改动，并遵守 `<session_history untrusted="true">` 安全规则。 | 「查一下这个仓库上次 Codex 会话改了什么」 |
| `session-handoff` | 把长会话或跨工具交接提炼为「背景 → 已做决策 → 改动文件 → 踩坑点 → 下一步」，可写入 `.memory/` 或交接文件。 | 「把上一段长会话整理成交接笔记放到 `.memory/`」 |

## MCP 工具、Resources 与 Prompts

| 分类 | 名称 | 说明 |
| --- | --- | --- |
| 只读工具（7 个） | `list_recent_sessions`、`search_sessions`、`get_context`、`get_session`、`grep_sessions`、`get_session_changes`、`get_file_sessions` | 默认开启；无 7 天或 30 轮限制。 |
| 精准过滤 | `model`、`tool_name`、`since`、`until`、`has_error` | `search_sessions` 与 `grep_sessions` 的可选参数。 |
| 导出工具 | `export_session_markdown` | 始终注册；默认仅返回 Markdown 文本（传 `output_path` 写文件需开启写模式）。 |
| 可选写工具 | `rename_session`、`pin_session`、`hide_session` | 仅在 `--enable-write-tools` 或 `SESSION_HUB_ENABLE_WRITE_TOOLS=1` 时注册；**只改 SQLite 元数据**，不碰源 JSONL。 |
| Resources | `session://recent`、`session://{session_id}/changes` | 含冒号的 `session_id` 请用 `encodeURIComponent`。 |
| Prompts | `resume-last-task`、`weekly-summary` | 内置复用提示模板，历史内容统一带 `untrusted` 安全标记。 |

## 延伸阅读

- [安装与部署指南](/zh/install)
- [架构设计与安全边界](/zh/architecture)
- [功能清单与防回归基线](/zh/FEATURES)
- [更新日志](https://github.com/fandesfyf/session-hub/blob/main/CHANGELOG.md)