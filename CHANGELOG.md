# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.9] - 2026-12-30

### Added & Improved

- **Progress-bar backend installer & formal prompts**: replaced terminal popup with a smooth `withProgress` notification bar for installing/updating/uninstalling `@session-hub/cli` & `@session-hub/mcp-server` with concise, non-truncated buttons.
- **Settings service controls & security note**: added **Update backend** and **Uninstall backend** buttons plus explicit security & boundary notes inside Settings (`SetupView.tsx`).
- **First-run MCP & Skills onboarding**: after daemon startup and version check, prompts to install MCP & Skills if none are configured yet across Cursor, Claude Desktop, and Codex.
- **Accurate `shub` path display**: resolved bare `"shub"` to its real executable path on `PATH` in `shub-channel.ts` so Settings shows the true source (`release`) and full path.

## [0.1.8] - 2026-12-30

### Added & Fixed

- **Matching-version install & mismatch prompts**: on startup, if `shub` is missing or daemon version differs from the extension version, prompts to automatically install the exact matching npm release (`@session-hub/cli@<version>` & `@session-hub/mcp-server@<version>`) in a terminal or restart the daemon.
- **CI**: fixed `shub-channel.test.ts` on Windows by using `process.platform` and `path.delimiter`.

## [0.1.7] - 2026-12-30

### Fixed & Improved

- **Daemon stability (EPIPE crash loop fix)**: stopped destroying child `stderr` after ready line (`stdio: ['ignore', 'pipe', 'ignore']`), added EPIPE guards, and added rotated persistent daemon logging (`~/.local/share/session-hub/daemon.log`, 5 MB rotation).
- **New CLI commands**: added `shub daemon stop [--json]` and `shub uninstall [--target cursor|claude|codex|all] [--purge-data] [--dry-run] [--json]`, plus `shub install-skill --skill <id>`.
- **Full extension i18n (`zh-CN` / `en`)**: fixed `ready.locale` not triggering React re-renders (`setLocaleEpoch`), migrated remaining hardcoded strings across all Webview pages to `t()`, added 16 missing `package.nls*.json` keys, and added `i18n.test.ts`.
- **Settings & onboarding UX**: added per-platform collapsible skill descriptions & independent enable/disable toggles, MCP remove button, chip-based collapsible built-in Skills & MCP guide, `shub` source detection with guarded `sessionHub.shubPath` dev/release switching, version/commit diff details, and a missing-`shub` terminal install prompt.
- **Marketplace & Docs**: redesigned extension README (centered hero, badges, concise tables), achieved full EN/ZH route parity on VitePress (`ignoreDeadLinks: false`), registered `<PromoVideo />`, and added browser-language auto-redirect to `/zh/`.

## [0.1.6] - 2026-12-30

### Added & Improved

- **Optional MCP session management tools (default read-only)**: added `export_session_markdown` (always registered; returns Markdown text, `output_path` requires write mode) and write-gated `rename_session`, `pin_session`, `hide_session` (enabled only with `--enable-write-tools` or `SESSION_HUB_ENABLE_WRITE_TOOLS=1`; updates SQLite metadata only, never provider JSONL).
- **Bundled `session-handoff` Agent Skill**: added `skills/session-handoff/SKILL.md` for distilling cross-CLI handoff notes; updated `copy-skill-asset.mjs` and `shub install-skill` to bundle and install all skills.
- **Precision MCP search filters**: added optional `model`, `tool_name`, `since`, `until`, and `has_error` filters to `search_sessions` and `grep_sessions`.
- **MCP Resources & Prompts**: registered `session://recent`, template `session://{session_id}/changes`, and prompts `resume-last-task` and `weekly-summary`.
- **In-extension & site documentation**: added a built-in Skills & MCP reference card in Settings (`SetupView.tsx`, bilingual), and updated `README`, extension `README`, and VitePress guides with complete Skills usage and MCP reference tables.
- **CI**: added a post-build check verifying bundled skills in `packages/cli/assets/skills/`.

## [0.1.5] - 2026-12-29

### Added & Improved

- **In-session search highlight & navigation**: highlights all matches across rendered Markdown, code blocks, and raw text with `1 / N` counter, prev/next buttons, and `Enter` / `Shift+Enter` wrap-around cycling; auto-expands collapsed `<details>` blocks containing a hit.
- **Session detail & list UX**: added Rendered vs Raw message view toggle, fixed Markdown list items with indented code fences, enlarged top nav tab labels/icons and session list font/buttons, and added a hover Copy Resume command button.
- **Dashboard & Settings**: cached usage stats by timeframe for instant `7d / 30d / All` switching with consolidated daemon fetches; added axes and plot-wide hover tooltip to the activity trend chart; grouped Settings cleanly with version/build metadata (commit SHA8 + build date) and GitHub/docs/changelog/releases/issues links in the footer; renamed Extensions tab label (`扩展`).
- **Build info & docs**: embedded `build-info.json` at CLI build time and exposed it on `/health`; added bilingual VitePress documentation site deployed to GitHub Pages on `main`.
- **CI**: moved `macos-latest` to a scheduled/manual job to avoid runner capacity failures.

## [0.1.4] - 2026-12-28

### Added & Fixed

- **Cross-platform support (Linux / macOS / Windows)**: `decodeCursorProjectSlug` now resolves hidden dot-dirs (e.g. `.config`), preserves trailing hyphenated names (e.g. `mr-2433-34`), and supports macOS `/Users/...` and Windows drive-letter paths; `wrapResumeWithCd` supports POSIX `cd '...' &&` and Windows `cd /d "..." &&`; sanitized `:` and illegal characters in archive filenames; added 3-OS GitHub Actions CI matrix (ubuntu + windows green).
- **Sessions list & detail UX**: added `groupBy` selector (`project` default, `none`, `provider`, `model`); added `docs/FEATURES.md` regression baseline; removed redundant `所有文件` dropdown in detail view; added CCAssist-style bottom usage strip (cache hit %, cost, turns, sparkline) and deduplicated expandable changed-files drawer; pre-seeded title/meta/`cwd` on `openSession` so Resume and Copy Resume work immediately while loading.

## [0.1.3] - 2026-12-28

### Added & Fixed

- **npm packaging fixes**: symlink-safe `session-hub-mcp` entry (`realpathSync`), `shub install-mcp --help` & npm-aware launch resolution, bundled `SKILL.md` in `@session-hub/cli/assets`, and dynamic package version reporting (`core` / `cli` / `mcp-server` / `/health`).
- **Live quota parity (#11, #12)**: Linux Secret Service / dbus decryption for Cursor with Included + On-Demand dual windows, `agy usage --json` for Antigravity, `grok usage --json` (Cursor OIDC) for Grok, custom-gateway/provider messages for Claude/Codex, and Antigravity cache-read offline pricing.
- **Async non-blocking daemon**: converted quota CLI/secret subprocess calls to async `execFile`, added `POST /quota/refresh` in-flight deduplication, and stopped treating request timeouts as stale daemon transports.
- **Sidebar live FTS search**: debounced 180ms `search/preview` (`quick` mode) merges full-text message hits with local title/project matches right in the sidebar, with highlighted snippets and zero empty flash.
- **UI & state polish**: unified sidebar labels (`会话 / 仪表盘 / 配置 / 设置`), single-column quota list with active providers first and day/hour/minute reset countdowns, preserved Sessions state across tab switches with `useDeferredValue`, pinned controls in both list and detail views, single clear button in project picker, i18n completion, and Antigravity `[thinking]…[/thinking]` delimiter + noise-dir filter.

## [0.1.2] - 2026-12-26

### Added & Improved

- **Redesigned icon**: new geometric converging-hub `128×128` `icon.png` and transparent monochrome Activity Bar `icon.svg`.
- **Searchable project picker**: replaced native `<select>` with custom `ProjectSelectDropdown` (portal popover, live filter by folder name or `~` path, current workspace pinned, session counts).
- **Single-row group headers & Antigravity workspace**: inferred `cwd` from Antigravity tool calls (falling back to `~`), single left-aligned row with folder name, truncated path, and copy-path button.
- **Session detail polish**: fixed `h1–h6` headings, nested lists, and link-safe Markdown; folded consecutive intermediate thinking/tool turns into one summary row; exposed real turn timestamps/models and dropped bare `— · provider` footers; added header button tooltips and typography polish.
- **Daemon reconnect & Dashboard**: clicking offline status bar item triggers `session-hub.reconnectDaemon`; added offline reconnect bar on Dashboard; collapsed "By Model" chart past Top 8 with expand/collapse toggle.
- **Open VSX publishing**: automated publishing to Open VSX on `v*` tags via `OVSX_TOKEN`.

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

[0.1.9]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.9
[0.1.8]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.8
[0.1.7]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.7
[0.1.6]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.6
[0.1.5]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.5
[0.1.4]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.4
[0.1.3]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.3
[0.1.2]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.2
[0.1.1]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.1
[0.1.0]: https://github.com/fandesfyf/session-hub/releases/tag/v0.1.0