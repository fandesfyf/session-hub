# Session Hub Feature Baseline

> Reference checklist of core capabilities, key files, and invariants to preserve across changes.

## 1. Read-only Indexing & Background Daemon

| Feature | Key Files | Invariant |
| --- | --- | --- |
| 5 provider adapters (`cursor`, `codex`, `claude`, `antigravity`, `grok`) | `packages/core/src/providers/*`, `packages/core/src/indexer.ts` | Provider directories remain **read-only**; malformed JSONL lines are skipped and counted |
| Standalone `shub serve --watch` | `packages/cli/src/cli.ts`, `packages/cli/src/lib/daemon-server.ts`, `packages/vscode-ext/src/daemon-client.ts` | Detached process; survives individual IDE window closes |
| `daemon.endpoint.json` reuse & reconnect | `packages/core/src/daemon-endpoint.ts`, `packages/vscode-ext/src/daemon-client.ts` | Re-read endpoint and reconnect on stale port/token; never SIGTERM a live daemon on `/health` timeout |
| `fs.watch` single-file fast path | `packages/cli/src/lib/bg-indexer.ts` | Ignores `mcps/`, `terminals/`, `assets/`, `~staging`, `.tmp`, `.lock` |
| Multi-window `data_revision` sync | `packages/core/src/contracts/daemon.ts`, `packages/vscode-ext/src/webview/message-host.ts` | Silent list refresh when revision advances without interrupting active detail view |
| Async quota subprocesses + dedupe | `packages/cli/src/lib/daemon-server.ts` | Non-blocking `execFile`; in-flight dedupe on `POST /quota/refresh` |

## 2. Sessions List & Detail

| Feature | Key Files | Invariant |
| --- | --- | --- |
| Full list load (up to 10,000) | `App.tsx`, `message-host.ts` | Preserves state across tab switches (`.sessions-tab-host`) |
| Live sidebar FTS search | `SessionsView.tsx`, `merge-session-search-results.ts` | `quick` mode, 180ms debounce, `useDeferredValue` |
| Searchable project picker & grouping | `SessionsView.tsx`, `shell.css` | Group by `project` (default), `none`, `provider`, or `model` |
| Hover Copy Resume command | `SessionsView.tsx` | Prepends `cd` to workspace path before CLI resume command |
| Rendered vs Raw toggle | `SessionDetailView.tsx`, `markdown.tsx` | Supports `h1–h6`, nested lists, indented fences, folded thinking |
| In-session search highlight & cycle | `SessionDetailView.tsx`, `shell.css` | `1 / N` counter, `Enter` / `Shift+Enter` wrap-around, auto-expands `<details>` hits |
| Bottom usage strip & changed-files drawer | `session-detail-meta.ts`, `aggregate-file-changes.ts` | Deduplicated by `file_path`; SVG sparkline when turn tokens exist |

## 3. Dashboard, Extensions & Settings

| Feature | Key Files | Invariant |
| --- | --- | --- |
| Cached `7d` / `30d` / `all` dashboard | `DashboardView.tsx` | Defaults to `30d`; log-scale heatmap; plot-wide trend hover tooltips |
| Quota cards | `DashboardView.tsx` | Cursor dual windows (Included + On-Demand); Antigravity/Grok JSON; day/hour/min reset countdown |
| Read-only Extensions scan | `agent-config.ts`, `AgentsView.tsx` | Redacts secrets and tokens |
| MCP & Skill per-platform controls | `SetupView.tsx`, `setup-status.ts`, `cli.ts` | Remove MCP; collapsible per-skill descriptions & independent enable/disable toggles (`--skill`) |
| Built-in docs, version & links footer | `SetupView.tsx`, `i18n.ts` | Extension + daemon version/commit SHA8; GitHub/Docs/Changelog/Releases/Issues links |

## 4. CLI, MCP & Skills

| Feature | Key Files | Invariant |
| --- | --- | --- |
| 7 read-only MCP tools + opt-in write tools | `packages/mcp-server/`, `packages/core/src/contracts/mcp.ts` | Original 7 tools backwards compatible; write tools require `--enable-write-tools` or `SESSION_HUB_ENABLE_WRITE_TOOLS=1` (SQLite metadata only) |
| Precision search filters | `packages/core/src/services/session-query-filters.ts`, `packages/mcp-server/src/scan-filters.ts` | Optional `model`, `tool_name`, `since`, `until`, `has_error` |
| MCP Resources & Prompts | `packages/mcp-server/src/server.ts` | `session://recent`, `session://{id}/changes`, `resume-last-task`, `weekly-summary` |
| Bundled Agent Skills | `skills/session-hub/`, `skills/session-handoff/` | Copied into `packages/cli/assets/skills/` and verified in CI |
| Bilingual docs & strict dead-link check | `docs/`, `.github/workflows/` | `ignoreDeadLinks: false`; full EN/ZH route parity |
