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

- **会话**：默认加载全量列表，即时 quick/deep 搜索、`@文件` 时间线筛选、排序/显示菜单、行内删除确认、详情页返回按钮与顶部元信息、底部 Token/改动条。
- **仪表板**：默认最近 30 天（`7 天` / `30 天` / `全部`），对数分档热力图、悬停详情浮层、本地 Cursor 套餐信息与可选五平台实时配额卡片。
- **代理**：只读扫描本机 Skills、Rules 与 MCP 配置（自动脱敏密钥）。
- **设置**：一键安装 MCP 与配套 Agent Skill（Cursor、Claude Desktop、Codex），以及各平台实时配额开关。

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

- [GitHub 仓库](https://github.com/fandesfyf/session-hub)
- [GitHub Releases](https://github.com/fandesfyf/session-hub/releases/latest)
- [更新日志](CHANGELOG.md)
