# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.1] - 2026-12-25

### Fixed

- **Antigravity (`agy`)**: read `PLANNER_RESPONSE.content` / `response` for assistant replies, attach `GENERIC` tool stdout to `toolCall.outputJson`, deduplicate replayed `USER_INPUT` turns, keep pending user through `SYSTEM_MESSAGE`, fold `[thinking]`, and wire `agy --resume <id>` (`ANTIGRAVITY_PARSER_VERSION` `1.1.4`).
- **Standalone daemon**: decouple `shub serve --watch` from IDE windows (`detached: true`, no `--parent-pid`), only exit on stdin EOF when `--parent-pid` is explicitly passed, never SIGTERM a live daemon on `/health` timeout, and auto-reconnect `DaemonClient` on stale port / `401`.
- **Session switching & multi-window sync**: clear stale detail state immediately on switch with `requestId` / active-session guards and `key={sessionId}`; expose `data_revision` on daemon status for silent multi-window list refresh.
- **Performance & UI**: single-file `fs.watch` fast path (`indexSingleSessionFile`) with 5-minute fallback scan, instant Settings load before daemon readiness, pinned detail header, concrete model names in detail header, cumulative token footer, redundant refresh icon cleanup, and "Restart background daemon" button in Settings.
- **Release & docs**: publish only `@session-hub/*` packages to npm in `release.yml`, and split pure English (`README.md`) and Chinese (`README.zh-CN.md`) docs.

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

[0.1.1]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.1
[0.1.0]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.0