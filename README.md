# session-hub

Local, offline, cross-CLI AI coding session hub — **MCP Server** + **CLI (`shub`)** + **VS Code / Cursor Extension**.

[![CI](https://github.com/fandesfyf/session-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/fandesfyf/session-hub/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/fandesfyf/session-hub)](https://github.com/fandesfyf/session-hub/releases/latest)
[![npm @session-hub/cli](https://img.shields.io/npm/v/@session-hub/cli?label=%40session-hub%2Fcli)](https://www.npmjs.com/package/@session-hub/cli)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

[English](#english) | [中文](#chinese)

---

<a id="english"></a>

## English

### Overview

`session-hub` indexes local conversation history from multiple AI coding CLIs and editors into a single searchable SQLite database on your machine — with **no 7-day / 3-day / 30-turn limits**, **no cloud account**, **no telemetry**, and **read-only access** to source session directories.

### Installation

**Requirements**: Node.js `>=20.11.0 <23.0.0` (Node 22 LTS recommended).

#### 1. CLI & MCP Server (via npm)

```bash
npm install -g @session-hub/cli @session-hub/mcp-server

# First full read-only index and health check
shub reindex --full
shub doctor

# Register MCP server and Agent Skill (preview with --dry-run first)
shub install-mcp --target cursor
shub install-skill --target cursor
```

Supported `--target` values: `cursor`, `claude`, `codex`, `all`.

#### 2. VS Code / Cursor Extension (via GitHub Releases)

Marketplace / Open VSX listings are coming next. For `v0.1.0`, download `session-hub-0.1.0.vsix` from [GitHub Releases](https://github.com/fandesfyf/session-hub/releases/latest) and install it locally:

```bash
# VS Code
code --install-extension session-hub-0.1.0.vsix --force

# Cursor
cursor --install-extension session-hub-0.1.0.vsix --force
```

Ensure `shub` is installed globally (step 1) or set `sessionHub.shubPath` in IDE settings, then reload the window.

#### 3. Build from Source

```bash
git clone https://github.com/fandesfyf/session-hub.git
cd session-hub
pnpm install
pnpm build

# Optional: build VSIX, stop stale daemons, and install into IDE
pnpm install:ext
```

### Core Features

- **Multi-provider read-only indexing**: `cursor`, `codex`, `claude`, `antigravity`, and `grok` (with reserved slots for `opencode`, `zcode`, `dsh`, and `copilot`).
- **Full-text search (CJK & English)**: SQLite WAL + FTS5 `trigram` tokenizer with automatic `LIKE` fallback for queries shorter than 3 characters, plus `quick` / `deep` modes and `@file` timeline lookup.
- **7 MCP tools** (`stdio` by default, optional loopback HTTP with Bearer auth):
  - `list_recent_sessions`
  - `search_sessions`
  - `get_context` (wrapped in `<session_history untrusted="true">`)
  - `get_session`
  - `grep_sessions`
  - `get_session_changes`
  - `get_file_sessions`
- **19 `shub` CLI subcommands** (all support `--json`): `reindex`, `list`, `search`, `context`, `show`, `grep`, `changes`, `timeline`, `usage`, `meta`, `export`, `import`, `archive`, `fork`, `convert`, `serve`, `install-mcp`, `install-skill`, `doctor`.
- **Offline VS Code / Cursor Extension** (4 tabs, zero runtime CDN):
  - **Sessions**: full-list load (up to 10,000), instant quick search, sort & display menu (date / messages / changed files / file size, compact rows, open in editor), inline delete confirmation, and detail view with back navigation, token bar, and single-row changes footer.
  - **Dashboard**: defaults to last 30 days (`7d` / `30d` / `all`), log-scale heatmap, interactive hover tooltips, local Cursor plan metadata, and optional provider quota refresh.
  - **Agents**: read-only scan of local Skills, Rules, and MCP configurations with automatic secret redaction.
  - **Settings**: one-click MCP & Agent Skill installer plus per-provider quota fetch switches.
- **Shared background daemon**: `shub serve --watch` uses `daemon.endpoint.json`, PID-tracked spawn lock, debounced `fs.watch`, and load-aware pause/resume.

### Common Commands

```bash
shub list --limit 10
shub search "your query"
shub context --tool codex --which last
shub grep "MODULE_NOT_FOUND" --limit 5
shub timeline ./README.md
shub usage
```

### Privacy & Security

- **Local-only by default**: reads CLI session directories read-only and stores the index in `~/.local/share/session-hub/` (override with `SESSION_HUB_DATA_DIR` or `SESSION_HUB_DB_PATH`).
- **No telemetry**: zero analytics or session-content upload.
- **Optional quota refresh**: live provider quota checks only run for providers enabled in settings and never log or persist tokens/JWTs.
- **Untrusted-history wrapper**: MCP `get_context` wraps past chats in `<session_history untrusted="true">`.
- **Offline pricing overrides**: customize model pricing rates via `~/.local/share/session-hub/pricing.json`.

### Packages

| Package | Description |
| --- | --- |
| [`@session-hub/core`](packages/core) | Provider adapters, incremental indexer, SQLite + FTS5, diff, pricing, archive, convert |
| [`@session-hub/cli`](packages/cli) | `shub` CLI and local loopback daemon (`shub serve`) |
| [`@session-hub/mcp-server`](packages/mcp-server) | Standalone MCP server (`stdio` / loopback HTTP Bearer) |
| [`packages/vscode-ext`](packages/vscode-ext) | VS Code / Cursor extension and offline React Webview UI |

### Documentation

- [Installation & Deployment Guide](docs/install.md)
- [Architecture & Security Boundaries](docs/architecture.md)
- [Changelog](CHANGELOG.md)
- [Agent Skill (`SKILL.md`)](skills/session-hub/SKILL.md)

### License

Apache-2.0 — see [LICENSE](LICENSE).

---

<a id="chinese"></a>

## 中文

### 项目简介

`session-hub` 将多个 AI 编码 CLI 与编辑器的本地会话历史统一索引到本机 SQLite 数据库中——**无 7 天 / 3 天 / 30 轮限制**、**无需云账号**、**无遥测上报**，并对源会话目录保持**严格只读**。

### 安装与部署

**环境要求**：Node.js `>=20.11.0 <23.0.0`（推荐 Node 22 LTS）。

#### 1. 通过 npm 安装 CLI 与 MCP 服务

```bash
npm install -g @session-hub/cli @session-hub/mcp-server

# 首次全量只读索引与体检
shub reindex --full
shub doctor

# 安装 MCP 服务与配套 Agent Skill（可先加 --dry-run 预览）
shub install-mcp --target cursor
shub install-skill --target cursor
```

`--target` 支持：`cursor`、`claude`、`codex`、`all`。

#### 2. 安装 VS Code / Cursor 插件（GitHub Releases）

插件商店（VS Code Marketplace / Open VSX）正在上架中。当前 `v0.1.0` 请从 [GitHub Releases](https://github.com/fandesfyf/session-hub/releases/latest) 下载 `session-hub-0.1.0.vsix` 后本地安装：

```bash
# VS Code
code --install-extension session-hub-0.1.0.vsix --force

# Cursor
cursor --install-extension session-hub-0.1.0.vsix --force
```

请确保已完成第 1 步安装全局 `shub`（或在插件设置中指定 `sessionHub.shubPath`），安装后执行一次 **Reload Window**。

#### 3. 从源码构建

```bash
git clone https://github.com/fandesfyf/session-hub.git
cd session-hub
pnpm install
pnpm build

# 可选：一键构建 VSIX、清理旧 daemon 并安装到 IDE
pnpm install:ext
```

### 核心功能

- **多数据源只读索引**：原生支持 `cursor`、`codex`、`claude`、`antigravity`、`grok`（预留 `opencode`、`zcode`、`dsh`、`copilot`）。
- **中英文全文搜索**：SQLite WAL + FTS5 `trigram` 分词，短词自动回退 `LIKE`，支持 `quick` / `deep` 双模式与 `@文件` 时间线筛选。
- **7 个独立 MCP 工具**（默认 `stdio`，可选本地 `127.0.0.1` HTTP Bearer）：
  - `list_recent_sessions`
  - `search_sessions`
  - `get_context`（使用 `<session_history untrusted="true">` 安全包裹）
  - `get_session`
  - `grep_sessions`
  - `get_session_changes`
  - `get_file_sessions`
- **19 个 `shub` CLI 子命令**（均支持 `--json`）：`reindex`、`list`、`search`、`context`、`show`、`grep`、`changes`、`timeline`、`usage`、`meta`、`export`、`import`、`archive`、`fork`、`convert`、`serve`、`install-mcp`、`install-skill`、`doctor`。
- **离线 VS Code / Cursor 插件**（4 个主标签，零运行时 CDN）：
  - **会话**：默认加载全量列表（上限 10,000），即时 quick 搜索、排序/显示菜单（日期/消息/更改文件数/文件大小、紧凑行、在编辑器中打开聊天）、行内删除确认、详情页返回按钮与顶部元信息、底部 Token/改动条。
  - **仪表板**：默认展示最近 30 天（`7 天` / `30 天` / `全部`），对数分档热力图、悬停详情浮层、本地 Cursor 套餐信息与可选实时配额卡片。
  - **代理**：只读扫描本机 Skills、Rules 与 MCP 配置（自动脱敏密钥）。
  - **设置**：一键安装/更新 MCP 与 Agent Skill，以及各平台实时配额开关。
- **共享后台守护进程**：`shub serve --watch` 支持 `daemon.endpoint.json` 复用、带 PID 的陈旧锁回收、防抖 `fs.watch` 与高负载自动暂停/续扫。

### 常用命令

```bash
shub list --limit 10
shub search "关键词"
shub context --tool codex --which last
shub grep "MODULE_NOT_FOUND" --limit 5
shub timeline ./README.md
shub usage
```

### 隐私与安全

- **默认纯本地**：只读索引各 CLI 会话目录，索引默认存于 `~/.local/share/session-hub/`（可用 `SESSION_HUB_DATA_DIR` 或 `SESSION_HUB_DB_PATH` 覆盖）。
- **零遥测**：不收集分析数据，不上传会话正文。
- **可选实时配额拉取**：仅请求你在设置中启用的平台官方接口，绝不记录、打印或落盘任何 token / JWT。
- **惰性历史隔离**：MCP `get_context` 输出统一包裹 `<session_history untrusted="true">`，防止历史文本被误当指令执行。
- **离线单价自定义**：可通过 `~/.local/share/session-hub/pricing.json` 覆盖内置模型单价。

### 子包说明

| 包名 | 说明 |
| --- | --- |
| [`@session-hub/core`](packages/core) | 适配器、增量索引、SQLite + FTS5、diff、定价、归档与互转 |
| [`@session-hub/cli`](packages/cli) | `shub` 命令行工具与本地 daemon（`shub serve`） |
| [`@session-hub/mcp-server`](packages/mcp-server) | 独立 MCP 服务（`stdio` / 本地 HTTP Bearer） |
| [`packages/vscode-ext`](packages/vscode-ext) | VS Code / Cursor 扩展与离线 React Webview UI |

### 文档导航

- [安装、部署与接入指南](docs/install.md)
- [架构设计与安全边界](docs/architecture.md)
- [更新日志（`CHANGELOG.md`）](CHANGELOG.md)
- [配套 Agent Skill（`SKILL.md`）](skills/session-hub/SKILL.md)

### 许可证

Apache-2.0 — 详见根目录 [LICENSE](LICENSE)。
