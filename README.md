# session-hub

Local, offline, cross-CLI AI coding session hub — **MCP Server** + **CLI (`shub`)** + **VS Code / Cursor Extension**.

[![CI](https://github.com/fandesfyf/session-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/fandesfyf/session-hub/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/fandesfyf/session-hub)](https://github.com/fandesfyf/session-hub/releases/latest)
[![npm @session-hub/cli](https://img.shields.io/npm/v/@session-hub/cli?label=%40session-hub%2Fcli)](https://www.npmjs.com/package/@session-hub/cli)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

**English** | [简体中文](README.zh-CN.md)

## Overview

`session-hub` indexes local conversation history from multiple AI coding CLIs and editors into a single searchable SQLite database on your machine — with **no 7-day / 3-day / 30-turn limits**, **no cloud account**, **no telemetry**, and **read-only access** to source session directories.

## Installation

**Requirements**: Node.js `>=20.11.0 <23.0.0` (Node 22 LTS recommended).

### 1. CLI & MCP Server (npm)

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

### 2. VS Code / Cursor Extension (GitHub Releases)

Marketplace and Open VSX listings are coming next. For `v0.1.5`, download `session-hub-0.1.5.vsix` from [GitHub Releases](https://github.com/fandesfyf/session-hub/releases/latest) and install it locally:

```bash
# VS Code
code --install-extension session-hub-0.1.5.vsix --force

# Cursor
cursor --install-extension session-hub-0.1.5.vsix --force
```

Ensure `shub` is installed globally (step 1) or set `sessionHub.shubPath` in IDE settings, then reload the window.

### 3. Build from Source

```bash
git clone https://github.com/fandesfyf/session-hub.git
cd session-hub
pnpm install
pnpm build

# Optional: build VSIX, stop stale daemons, and install into IDE
pnpm install:ext
```

## Features

- **Multi-provider read-only indexing**: `cursor`, `codex`, `claude`, `antigravity`, and `grok` (with reserved slots for `opencode`, `zcode`, `dsh`, and `copilot`).
- **Full-text search (CJK & English)**: SQLite WAL + FTS5 `trigram` tokenizer with automatic `LIKE` fallback for queries shorter than 3 characters, plus `quick` / `deep` modes and `@file` timeline lookup.
- **MCP server (`session-hub-mcp`)** (`stdio` by default, optional loopback HTTP with Bearer auth):
  - **7 read-only tools**: `list_recent_sessions`, `search_sessions`, `get_context` (wrapped in `<session_history untrusted="true">`), `get_session`, `grep_sessions`, `get_session_changes`, `get_file_sessions`.
  - **Precision filters** on `search_sessions` & `grep_sessions`: optional `model`, `tool_name`, `since`, `until`, `has_error`.
  - **Export & opt-in write tools**: `export_session_markdown` is always available (returns Markdown; writing `output_path` requires write mode). `rename_session`, `pin_session`, and `hide_session` are registered **only** when `--enable-write-tools` or `SESSION_HUB_ENABLE_WRITE_TOOLS=1` is set — and only update SQLite metadata, never provider JSONL.
  - **Resources**: `session://recent`, template `session://{session_id}/changes` (use `encodeURIComponent(sessionId)` when the ID contains `:`).
  - **Prompts**: `resume-last-task`, `weekly-summary`.
- **2 bundled Agent Skills** (installed via `shub install-skill --target cursor|claude|codex|all`):
  - **`session-hub`** ([`SKILL.md`](skills/session-hub/SKILL.md)): query cross-CLI history, recover context, inspect diffs, and enforce `<session_history untrusted="true">` safety.
  - **`session-handoff`** ([`SKILL.md`](skills/session-handoff/SKILL.md)): distill a long session or cross-CLI handoff into **Context → Decisions → Changed Files → Pitfalls → Next Steps**.
- **19 `shub` CLI subcommands** (all support `--json`): `reindex`, `list`, `search`, `context`, `show`, `grep`, `changes`, `timeline`, `usage`, `meta`, `export`, `import`, `archive`, `fork`, `convert`, `serve`, `install-mcp`, `install-skill`, `doctor`.
- **Offline VS Code / Cursor Extension** (4 tabs, zero runtime CDN):
  - **Sessions**: full-list load (up to 10,000), instant quick search, sort & display menu (date / messages / changed files / file size, compact rows, open in editor), inline delete confirmation, and detail view with back navigation, token bar, and single-row changes footer.
  - **Dashboard**: defaults to last 30 days (`7d` / `30d` / `all`), log-scale heatmap, interactive hover tooltips, local Cursor plan metadata, and optional provider quota refresh.
  - **Agents**: read-only scan of local Skills, Rules, and MCP configurations with automatic secret redaction.
  - **Settings**: one-click MCP & Agent Skill installer plus per-provider quota fetch switches.
- **Shared background daemon**: `shub serve --watch` uses `daemon.endpoint.json`, PID-tracked spawn lock, debounced `fs.watch`, and load-aware pause/resume.

## Common Commands

```bash
shub list --limit 10
shub search "your query"
shub context --tool codex --which last
shub grep "MODULE_NOT_FOUND" --limit 5
shub timeline ./README.md
shub usage
```

## Privacy & Security

- **Local-only by default**: reads CLI session directories read-only and stores the index in `~/.local/share/session-hub/` (override with `SESSION_HUB_DATA_DIR` or `SESSION_HUB_DB_PATH`).
- **No telemetry**: zero analytics or session-content upload.
- **Optional quota refresh**: live provider quota checks only run for providers enabled in settings and never log or persist tokens or JWTs.
- **Untrusted-history wrapper**: MCP `get_context` wraps past chats in `<session_history untrusted="true">`.
- **Offline pricing overrides**: customize model pricing rates via `~/.local/share/session-hub/pricing.json`.

## Packages

| Package | Description |
| --- | --- |
| [`@session-hub/core`](packages/core) | Provider adapters, incremental indexer, SQLite + FTS5, diff, pricing, archive, convert |
| [`@session-hub/cli`](packages/cli) | `shub` CLI and local loopback daemon (`shub serve`) |
| [`@session-hub/mcp-server`](packages/mcp-server) | Standalone MCP server (`stdio` / loopback HTTP Bearer) |
| [`packages/vscode-ext`](packages/vscode-ext) | VS Code / Cursor extension and offline React Webview UI |

## Documentation

- **[Documentation site (EN / 中文)](https://fandesfyf.github.io/session-hub/)**
- [Feature baseline for agents (zh-CN)](docs/FEATURES.md)
- [Installation & Deployment Guide (zh-CN)](docs/install.md)
- [Architecture & Security Boundaries (zh-CN)](docs/architecture.md)
- [Changelog](CHANGELOG.md)
- [Agent Skills (`session-hub`, `session-handoff`)](skills/)

## License

Apache-2.0 — see [LICENSE](LICENSE).
