<p align="center">
  <img src="media/icon.png" alt="Session Hub" width="84" />
</p>

<h1 align="center">Session Hub</h1>

<p align="center">
  Local, offline, cross-CLI AI coding session hub for <strong>Cursor</strong>, <strong>Claude Code</strong>, <strong>Codex</strong>, <strong>Antigravity</strong>, and <strong>Grok</strong>.
</p>

<p align="center">
  <a href="https://github.com/fandesfyf/session-hub/releases/latest"><img src="https://img.shields.io/github/v/release/fandesfyf/session-hub?style=flat-square" alt="Release" /></a>
  <a href="https://www.npmjs.com/package/@session-hub/cli"><img src="https://img.shields.io/npm/v/@session-hub/cli?label=npm&style=flat-square" alt="npm" /></a>
  <a href="https://github.com/fandesfyf/session-hub/stargazers"><img src="https://img.shields.io/github/stars/fandesfyf/session-hub?style=flat-square" alt="Stars" /></a>
  <a href="https://github.com/fandesfyf/session-hub/issues"><img src="https://img.shields.io/github/issues/fandesfyf/session-hub?style=flat-square" alt="Issues" /></a>
  <a href="https://github.com/fandesfyf/session-hub/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square" alt="License" /></a>
</p>

<p align="center">
  <strong>English</strong> · <a href="https://github.com/fandesfyf/session-hub/blob/main/packages/vscode-ext/README.zh-CN.md">简体中文</a> · <a href="https://fandesfyf.github.io/session-hub/">Docs</a> · <a href="https://github.com/fandesfyf/session-hub/releases/latest">Releases</a>
</p>

---

**Session Hub** unifies local conversation history from multiple AI coding CLIs into one fast, searchable SQLite index inside VS Code and Cursor — with **no cloud sync**, **no telemetry**, and **no 7-day or 30-turn limits**.

## Features

- **Unified Sessions**: Browse and search Cursor, Claude Code, Codex, Antigravity, and Grok sessions in one list with grouping (`project`, `none`, `provider`, `model`), sorting, and hover **Copy Resume** commands.
- **Rich Session Detail**: Toggle **Rendered** (Markdown + folded thinking) vs **Raw** view, search inside a session with live highlighting and `Enter` / `Shift+Enter` wrap-around navigation (`1 / N`), and inspect token usage and changed files.
- **Instant Dashboard**: Cached `7d` / `30d` / `all` switching, log-scale activity heatmap, interactive trend tooltips, local Cursor plan info, and optional live quota cards for five platforms.
- **Extensions Scanner**: Read-only view of local Skills, Rules, and MCP configurations across platforms with secrets automatically redacted.
- **One-Click MCP & Skills Setup**: Install, update, remove, or toggle **MCP** and individual bundled **Skills** per platform (Cursor, Claude Desktop, Codex) right inside Settings.
- **Privacy by Default**: Strictly read-only access to provider directories; all indexed data stays under `~/.local/share/session-hub/`.

## Prerequisites

- **Node.js**: `>=20.11.0 <23.0.0` (Node 22 LTS recommended)
- **CLI & MCP packages**: install globally so the background daemon (`shub serve`) is available:

```bash
npm install -g @session-hub/cli @session-hub/mcp-server
```

## Quick Start

1. Run your first read-only index and health check:
   ```bash
   shub reindex --full
   shub doctor
   ```
2. Open the **Session Hub** icon in the Activity Bar.
3. Open **Settings** inside Session Hub to install **MCP** and **Agent Skills** for Cursor, Claude Desktop, or Codex.
4. Reload the window if you update the extension or daemon.

## Built-in Agent Skills

| Skill | Purpose |
| --- | --- |
| `session-hub` | Search cross-CLI history, recover context (`get_context`), and inspect diffs with `<session_history untrusted="true">` isolation. |
| `session-handoff` | Distill a long session into **Context → Decisions → Changed Files → Pitfalls → Next Steps** for cross-CLI handoff or `.memory/`. |

Manage skills globally via `shub install-skill --target cursor|claude|codex|all`, or toggle each skill independently under **Settings → MCP & Skill Setup**.

## MCP Server (`session-hub-mcp`)

| Category | Names | Notes |
| --- | --- | --- |
| **Read-only tools (7)** | `list_recent_sessions`, `search_sessions`, `get_context`, `get_session`, `grep_sessions`, `get_session_changes`, `get_file_sessions` | Default mode; no time-window cap. |
| **Search filters** | `model`, `tool_name`, `since`, `until`, `has_error` | Optional parameters on `search_sessions` & `grep_sessions`. |
| **Export & write tools** | `export_session_markdown`, `rename_session`, `pin_session`, `hide_session` | Mutations require `--enable-write-tools` or `SESSION_HUB_ENABLE_WRITE_TOOLS=1` (SQLite metadata only). |
| **Resources & Prompts** | `session://recent`, `session://{id}/changes`, `resume-last-task`, `weekly-summary` | Built-in reusable context & prompts. |

## Configuration

| Setting | Default | Description |
| --- | --- | --- |
| `sessionHub.shubPath` | `""` | Path to `shub` if not on `PATH` |
| `sessionHub.autoRefresh` | `true` | Periodically refresh status bar indicators |
| `sessionHub.backgroundIndex` | `true` | Run incremental indexing while idle |
| `sessionHub.maxLoadRatio` | `0.75` | Pause background indexing when 1m loadavg / cores exceeds this ratio |
| `sessionHub.quotaFetch.*` | `true` | Per-provider live quota pull on the dashboard |

## Links

- [Documentation Site](https://fandesfyf.github.io/session-hub/)
- [GitHub Repository](https://github.com/fandesfyf/session-hub)
- [GitHub Releases](https://github.com/fandesfyf/session-hub/releases/latest)
- [Report an Issue](https://github.com/fandesfyf/session-hub/issues)
- [Changelog](https://github.com/fandesfyf/session-hub/blob/main/CHANGELOG.md)
