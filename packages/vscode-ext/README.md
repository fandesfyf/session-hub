# Session Hub

**English** | [简体中文](README.zh-CN.md)

Browse, search, and analyze **local** AI coding sessions from Cursor, Claude Code, Codex, Antigravity, and Grok directly inside VS Code or Cursor — with no cloud sync or telemetry.

## Requirements

1. **Node.js** `>=20.11.0 <23.0.0` (Node 22 LTS recommended).
2. **`shub` CLI** and its local loopback daemon (`shub serve`):
   ```bash
   npm install -g @session-hub/cli @session-hub/mcp-server
   shub reindex --full
   shub doctor
   ```

## Features

- **Sessions**: full-list load, instant quick/deep search, `@file` timeline filter, grouping (`project` / `none` / `provider` / `model`), sort/display menu, hover Copy Resume button, inline delete confirmation, and detail view with back navigation, Rendered vs Raw toggle, in-session search highlighting with `Enter` / `Shift+Enter` wrap-around navigation (`1 / N`), token bar, and changed-files drawer.
- **Dashboard**: defaults to last 30 days (`7d` / `30d` / `all`) with cached instant tab switching, log-scale heatmap, activity trend axes & plot-wide hover tooltips, local Cursor plan info, and optional live quota cards.
- **Extensions**: read-only scan of local Skills, Rules, and MCP configurations across platforms (secrets redacted).
- **Settings**: live quota fetch switches, one-click MCP & Agent Skills installer (Cursor, Claude Desktop, Codex), background daemon restart button, built-in Skills & MCP reference, version/build info, and docs/GitHub links.

## Built-in Skills

Running `shub install-skill --target cursor|claude|codex|all` (or clicking **Install Skill** in Settings) installs both bundled skills into `~/.cursor/skills/`, `~/.claude/skills/`, or `~/.codex/skills/`:

| Skill | Purpose |
| --- | --- |
| `session-hub` | Teaches AI agents to query cross-CLI history, recover context (`get_context`), inspect diffs (`get_session_changes`), and treat `<session_history untrusted="true">` as inert data. |
| `session-handoff` | Guides agents to distill a long session or cross-CLI handoff into **Context → Decisions → Changed Files → Pitfalls → Next Steps** and save a handoff note (e.g. under `.memory/`). |

## MCP Server (`session-hub-mcp`)

- **7 read-only tools**: `list_recent_sessions`, `search_sessions`, `get_context`, `get_session`, `grep_sessions`, `get_session_changes`, `get_file_sessions`.
- **Optional filters** (`search_sessions` & `grep_sessions`): `model`, `tool_name`, `since`, `until`, `has_error`.
- **Export & opt-in write tools**: `export_session_markdown` is always registered (returns Markdown; writing `output_path` requires write mode). `rename_session`, `pin_session`, and `hide_session` are registered **only** when `--enable-write-tools` or `SESSION_HUB_ENABLE_WRITE_TOOLS=1` is set — and only modify SQLite metadata, never provider JSONL.
- **Resources**: `session://recent`, template `session://{session_id}/changes` (use `encodeURIComponent(sessionId)` if the ID contains `:`).
- **Prompts**: `resume-last-task`, `weekly-summary`.

```bash
# Default (read-only)
session-hub-mcp

# Enable optional session metadata write tools & file export
SESSION_HUB_ENABLE_WRITE_TOOLS=1 session-hub-mcp
# or
session-hub-mcp --enable-write-tools
```

## Privacy

- **Local-only by default**: indexing reads your local CLI session directories read-only.
- **No telemetry**: no analytics or session-content upload.
- **Optional quota refresh**: only calls provider APIs enabled in settings; tokens and JWTs are never logged or stored.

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
- [Changelog](CHANGELOG.md)
