# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-25

First stable release of **session-hub**: local, offline, cross-CLI AI coding session history.

### Added

- **Multi-provider read-only indexing** for Cursor, Codex, Claude Code, Antigravity, and Grok (reserved slots for OpenCode, ZCode, DSH, Copilot).
- **7 MCP tools** (`list_recent_sessions`, `search_sessions`, `get_context`, `get_session`, `grep_sessions`, `get_session_changes`, `get_file_sessions`) with optional loopback HTTP Bearer mode.
- **`shub` CLI** with **19 subcommands** and JSON output; shared **`shub serve`** daemon with `fs.watch`, spawn lock, and load-aware background indexing.
- **VS Code / Cursor extension** with offline React Webview UI (4 tabs: Sessions, Dashboard, Agents, Settings).
- **Dashboard** default **30-day** window, log-scale activity heatmap, offline pricing, and live quota fetch settings for five platforms.
- Session detail **context / changed-files bars**, sort & display menu, and sidebar filter layout improvements.

### Packages

- `@session-hub/core`, `@session-hub/cli`, `@session-hub/mcp-server`, and marketplace VSIX `session-hub` **0.1.0**.

[0.1.0]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.0