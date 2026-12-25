# session-hub

**Local, offline, cross-CLI AI coding session hub** — **MCP Server** + **CLI (`shub`)** + **VS Code / Cursor Extension**.

**纯本地、离线、跨 CLI 的 AI 编码会话中心** — **MCP 服务** + **CLI（`shub`）** + **VS Code / Cursor 插件**。

[English](#english) · [中文](#中文)

---

<a id="english"></a>

## English

### Overview

`session-hub` unifies local conversation history from multiple AI coding CLIs and editors into a single searchable, offline index — with **no 7-day / 3-day / 30-turn commercial limits**, **no cloud account**, **no telemetry**, and **no external network calls**.

It is a clean-room open-source implementation aligned with CCAssist's core local workflows and MCP tool surface.

### Features

- **Multi-provider indexing (read-only on source dirs)**
  - Ready out of the box: `cursor`, `codex`, `claude`, `antigravity` (dual brain dirs), `grok`
  - Reserved adapter slots: `opencode`, `zcode`, `dsh`, `copilot`
- **Unlimited local history & full-text search**
  - SQLite WAL + **FTS5 `trigram`** tokenizer for CJK + English substring search (auto-fallback to `LIKE` for queries shorter than 3 chars)
  - Quick mode (indexed prompts/titles/paths) and Deep mode (streaming scan across assistant replies and tool outputs, with early stop & cursor pagination)
  - Source files removed by upstream CLIs are **never deleted** from the index (`source_missing = 1`)
- **7 MCP tools (standalone `stdio` + optional `127.0.0.1` HTTP Bearer)**
  - `list_recent_sessions` (with index freshness metadata)
  - `search_sessions` (`quick` / `deep`, auto-fallback + `hint`, cursor pagination)
  - `get_context` (`which: "last"`, `exclude_session_id`, `turn_count: 0`, `max_chars` budget, `<session_history untrusted="true">` safety wrapper)
  - `get_session` (reverse-paginated turns or single turn with `max_tool_chars`)
  - `grep_sessions` (streaming literal/simple regex scan including tool output)
  - `get_session_changes` (`summary` / `diff` two-step flow)
  - `get_file_sessions` (AI `git blame` / File Timeline)
- **Rich CLI (`shub`) & local daemon (`shub serve`)**
  - 19 subcommands, all supporting `--json` output: `reindex`, `list`, `search`, `context`, `show`, `grep`, `changes`, `timeline`, `usage`, `meta`, `export`, `import`, `archive`, `fork`, `convert`, `serve`, `install-mcp`, `install-skill`, `doctor`
- **VS Code / Cursor (Grok Build) Extension**
  - Activity Bar, `Sessions` & `File Timeline` TreeViews, status bar health/quota indicator
  - Offline React Webview UI (zero runtime CDN) with 4 tabs:
    - **Sessions**: full-list load (default up to 10,000), instant quick search & deep search, `@file` timeline filter, sort/display menu (date / messages / changed files / file size, compact rows, open in editor), inline delete confirmation, sticky changed-files bar, and `← 返回` navigation in both sidebar and main editor tab
    - **Dashboard**: defaults to **30 days** (`7d / 30d / all`), hover tooltips on heatmap/trend/provider/model charts, log-scale heatmap contrast, local Cursor membership (`pro_plus` etc.) & estimated context tokens, Codex quota snapshots
    - **Agents**: read-only local scan of Skills, Rules, and MCP configs across providers (secrets redacted)
    - **Settings**: one-click MCP & Agent Skill installer for Cursor, Claude Desktop, and Codex
  - Shared local loopback `shub serve --watch` daemon (`daemon.endpoint.json`, PID-tracked spawn lock, debounced `fs.watch`, load-aware pause/resume, compact corner indexing ring badge)
  - Never loads native `better-sqlite3` inside the Extension Host
- **Safety & archiving**
  - Full JSONL snapshots with `sha256` verification, Markdown export/import, fork from any turn, Claude ↔ Codex conversion
  - Apply / Undo / Reapply with pre-write backup, LF/CRLF preservation, and hash-based conflict detection

### Install v0.1.0 (npm)

Published packages (no cloud account required for local indexing):

```bash
npm i -g @session-hub/cli @session-hub/mcp-server
shub reindex --full
shub doctor
```

Add MCP via `shub install-mcp --target cursor` (or `claude` / `codex`). VS Code extension: install the `.vsix` from [GitHub Releases](https://github.com/fandesfyf/session-hub/releases) or Open VSX after `v0.1.0` is published.

### Privacy

- **Local-only indexing** by default: reads CLI session directories on disk (read-only); no session content upload.
- **No telemetry** in `shub`, MCP server, or extension; optional dashboard quota calls only hit provider APIs you enable in settings.
- MCP outputs wrap history in `<session_history untrusted="true">` so agents treat past chat as inert data.

### Quick Start

**Requirements**: Node.js `>=20.11.0 <23.0.0` (**Node 22 LTS recommended**; Node 24+ may require rebuilding `better-sqlite3`), `pnpm` `9.x`, VS Code `^1.95.0` for the extension. See [Installation Guide](docs/install.md) for native toolchain, Claude Desktop MCP paths per OS, `shub serve` flags, and `SESSION_HUB_DATA_DIR` vs `SESSION_HUB_DB_PATH`.

```bash
# 1. Install dependencies and build all packages
pnpm install
pnpm build

# 2. First full read-only index & health check
./packages/cli/bin/shub reindex --full
./packages/cli/bin/shub doctor

# 3. Preview and install MCP + Agent Skill (drop --dry-run to write)
./packages/cli/bin/shub install-mcp --target cursor --dry-run
./packages/cli/bin/shub install-skill --target cursor --dry-run
```

Optional symlink for global `shub`:

```bash
ln -sf "$(pwd)/packages/cli/bin/shub" ~/.local/bin/shub
```

Common commands:

```bash
shub list --limit 10
shub search "your query"
shub context --tool codex --which last
shub grep "MODULE_NOT_FOUND" --limit 5
shub timeline ./README.md
shub usage
```

### MCP Client Setup

- **Cursor (Grok Build)**: `shub install-mcp --target cursor` (merges into `~/.cursor/mcp.json`)
- **Claude Desktop / Claude Code**: `shub install-mcp --target claude` or `claude mcp add session-hub -- node /abs/path/to/session-hub/packages/mcp-server/dist/index.js`
- **Codex CLI**: `shub install-mcp --target codex` (merges `[mcp_servers.session-hub]` into `~/.codex/config.toml`)
- **HTTP mode (optional, loopback only)**: `SESSION_HUB_MCP_TOKEN=<secret> node packages/mcp-server/dist/index.js --http --port 39217`

### Documentation

- [Installation & Deployment Guide](docs/install.md)
- [Architecture & Security Boundaries](docs/architecture.md)
- [Agent Skill (`SKILL.md`)](skills/session-hub/SKILL.md)

### Build & Install Extension (One Command)

```bash
# Build all packages, package VSIX, stop old daemons, clear stale lock/endpoint, and install
pnpm install:ext

# Options
bash scripts/install-vscode-ext.sh --no-build --profile ccc --cli cursor
```

Reload the IDE window after installation so the extension host connects to the refreshed daemon.

### Project Structure

```text
session-hub/
├── packages/
│   ├── core/          # Providers, incremental indexer, SQLite+FTS5, diff, pricing, archive, convert, apply
│   ├── mcp-server/    # Standalone MCP server (stdio / optional 127.0.0.1 HTTP Bearer)
│   ├── cli/           # shub CLI + loopback daemon (shub serve)
│   └── vscode-ext/    # Extension host + offline React Webview UI (webview-ui/)
├── skills/
│   └── session-hub/   # Bundled Agent Skill (SKILL.md)
├── fixtures/          # Sanitized minimal test fixtures
└── docs/              # Setup & architecture docs
```

### License

Apache-2.0 — see [LICENSE](LICENSE).

---

<a id="中文"></a>

## 中文

### 项目简介

`session-hub` 将多个 AI 编码 CLI 与编辑器的本地会话历史统一到一个可检索的离线索引中——**无 7 天 / 3 天 / 30 轮商业时间窗口限制**、**无需登录账号**、**无遥测上报**、**零外部网络请求**。

本项目为全新净室开源实现，核心本地能力与 MCP 工具面与 CCAssist 对齐。

### 核心功能

- **多数据源只读索引**
  - 首发支持：`cursor`、`codex`、`claude`、`antigravity`（兼容双 brain 目录）、`grok`
  - 预留扩展：`opencode`、`zcode`、`dsh`、`copilot`
- **无限历史与中英文全文搜索**
  - SQLite WAL + **FTS5 `trigram`** 分词，中英文子串通吃（查询长度 `< 3` 自动回退 `LIKE`）
  - `quick` 模式（索引内毫秒级搜提问/标题/路径）与 `deep` 模式（按时间倒序流式扫助手回复，支持早停与游标分页）
  - 源工具清理旧会话后**不删除历史索引**（仅标记 `source_missing = 1`）
- **7 个独立 MCP 工具（默认 `stdio`，可选 `127.0.0.1` HTTP Bearer）**
  - `list_recent_sessions`（含索引新鲜度 `index_freshness`）
  - `search_sessions`（`quick` / `deep`，无果自动回退并附 `hint`）
  - `get_context`（`which: "last"`、`exclude_session_id`、`turn_count: 0`、`max_chars` 预算、`<session_history untrusted="true">` 惰性历史安全包装）
  - `get_session`（按 Turn 倒序分页或指定 `turn`，支持 `max_tool_chars`）
  - `grep_sessions`（字面量/简单正则直扫原文含工具输出）
  - `get_session_changes`（`summary` / `diff` 两段式）
  - `get_file_sessions`（AI 版 `git blame` / 文件时间线）
- **CLI（`shub`）与长驻本地 daemon（`shub serve`）**
  - 19 个子命令，全部支持 `--json` 输出：`reindex`、`list`、`search`、`context`、`show`、`grep`、`changes`、`timeline`、`usage`、`meta`、`export`、`import`、`archive`、`fork`、`convert`、`serve`、`install-mcp`、`install-skill`、`doctor`
- **VS Code / Cursor（Grok Build）插件**
  - Activity Bar 图标、`Sessions` 与 `File Timeline` 侧边栏、状态栏健康/额度指示
  - 离线 React Webview（零运行时 CDN），4 个主标签：
    - **会话**：默认加载全量会话（上限 10,000），毫秒级 quick 搜索与流式 deep 搜索、`@文件` 时间线筛选、右上角排序/显示菜单（日期/消息/更改文件数/文件大小、紧凑行、在编辑器中打开聊天，每项带悬浮说明）、侧栏与主编辑器 Tab 均支持 `← 返回`
    - **仪表板**：默认展示 **最近 30 天**（支持 `7 天 / 30 天 / 全部` 切换与刷新保持）、热力图对数分档、热力图/趋势/Provider/模型悬停浮层、本地 Cursor 套餐与上下文估算 token、Codex 配额快照
    - **代理**：只读扫描本机各工具的 Skills、Rules 与 MCP 配置（自动脱敏密钥）
    - **设置**：一键安装/更新 Cursor、Claude Desktop、Codex 的 MCP 与 Agent Skill
  - 通过共享本地 `shub serve --watch` 进程通信（`daemon.endpoint.json` 复用、带 PID 的陈旧锁回收、防抖 `fs.watch` + 高负载暂停/续扫、右下角紧凑圆形索引进度角标）
  - 不在 Extension Host 中直接加载原生 `better-sqlite3`
- **归档、互转与安全回写**
  - 完整 JSONL 快照归档（含 `sha256` 校验）、Markdown 导出/导回、任意 Turn Fork、Claude ↔ Codex 格式互转
  - Apply / Undo / Reapply：写前备份原文、保留 LF/CRLF 换行符、基于哈希检测外部修改冲突

### 安装 v0.1.0（npm）

```bash
npm i -g @session-hub/cli @session-hub/mcp-server
shub reindex --full
shub doctor
```

MCP：`shub install-mcp --target cursor`（或 `claude` / `codex`）。VS Code 插件可从 [GitHub Releases](https://github.com/fandesfyf/session-hub/releases) 的 `.vsix` 安装，或在 Open VSX 上架后搜索 **Session Hub**。

### 隐私说明

- **默认纯本地**：只读索引各 CLI 会话目录，不上传会话正文。
- **`shub` / MCP / 插件均无遥测**；仪表盘实时配额仅在设置开启时请求对应平台官方接口。
- MCP 输出使用 `<session_history untrusted="true">` 包裹，提醒 Agent 勿将历史对话当作指令。

### 快速开始

**环境要求**：Node.js `>=20.11.0 <23.0.0`（推荐 20 / 22 LTS）、`pnpm` `9.x`。

```bash
# 1. 安装依赖并构建全部子包
pnpm install
pnpm build

# 2. 首次全量只读索引与体检
./packages/cli/bin/shub reindex --full
./packages/cli/bin/shub doctor

# 3. 预览并安装 MCP 与配套 Agent Skill（去掉 --dry-run 即正式写入）
./packages/cli/bin/shub install-mcp --target cursor --dry-run
./packages/cli/bin/shub install-skill --target cursor --dry-run
```

可选：将 `shub` 软链到 `~/.local/bin` 全局使用：

```bash
ln -sf "$(pwd)/packages/cli/bin/shub" ~/.local/bin/shub
```

常用命令：

```bash
shub list --limit 10
shub search "关键词"
shub context --tool codex --which last
shub grep "MODULE_NOT_FOUND" --limit 5
shub timeline ./README.md
shub usage
```

### MCP 客户端接入

- **Cursor（含 Grok Build）**：`shub install-mcp --target cursor`（合并写入 `~/.cursor/mcp.json`）
- **Claude Desktop / Claude Code**：`shub install-mcp --target claude` 或 `claude mcp add session-hub -- node /绝对路径/session-hub/packages/mcp-server/dist/index.js`
- **Codex CLI**：`shub install-mcp --target codex`（自动合并写入 `~/.codex/config.toml` 的 `[mcp_servers.session-hub]` 段）
- **可选 HTTP 模式（仅本地回环）**：`SESSION_HUB_MCP_TOKEN=<secret> node packages/mcp-server/dist/index.js --http --port 39217`

### 文档导航

- [安装、部署与接入指南](docs/install.md)（含 MCP、Skill、VS Code / Cursor 插件与排查）
- [架构设计与安全边界](docs/architecture.md)
- [配套 Agent Skill（`SKILL.md`）](skills/session-hub/SKILL.md)

### 一键构建与安装插件

```bash
# 构建全部子包、打包 VSIX、清理旧 shub serve 进程与陈旧锁文件，并安装到指定 profile
pnpm install:ext

# 常用参数
bash scripts/install-vscode-ext.sh --no-build --profile ccc --cli cursor
```

安装完成后在 Cursor / VS Code 执行一次 **Reload Window** 即可加载新扩展与新 daemon。

### 目录结构

```text
session-hub/
├── packages/
│   ├── core/          # 纯 Node 核心库：适配器、增量索引、SQLite+FTS5、diff、定价、归档、互转、Apply/Undo
│   ├── mcp-server/    # 独立 MCP Server（stdio + 可选 127.0.0.1 HTTP Bearer）
│   ├── cli/           # CLI 工具 shub + 长驻本地 daemon（shub serve）
│   └── vscode-ext/    # VS Code / Cursor 扩展宿主 + 离线 React Webview UI（webview-ui/）
├── skills/
│   └── session-hub/   # 配套 Agent Skill（SKILL.md）
├── fixtures/          # 脱敏最小测试样本
└── docs/              # 安装部署与架构文档
```

### 数据目录与安全

- 默认索引目录：`~/.local/share/session-hub/`（可用 `SESSION_HUB_DATA_DIR` 或 `SESSION_HUB_DB_PATH` 覆盖）
- 对各源 CLI 会话目录默认**严格只读**
- 保持**零外网请求**默认策略：Cursor 精确剩余账单额度与 Antigravity 额度本机无存储，仪表板仅展示本地可读套餐类型（如 `pro_plus`）与上下文估算 token；模型离线单价可通过 `~/.local/share/session-hub/pricing.json` 覆盖
- MCP 上下文输出统一包裹 `<session_history untrusted="true">`，提醒 Agent 将其视为惰性历史数据而非指令

### 许可

Apache-2.0（见根目录 [LICENSE](LICENSE)）。
