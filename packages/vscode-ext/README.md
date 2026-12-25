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

- **Sessions**: full-list load, instant quick/deep search, `@file` timeline filter, sort/display menu, inline delete confirmation, and detail view with back navigation, token bar, and single-row changes footer.
- **Dashboard**: defaults to last 30 days (`7d` / `30d` / `all`), log-scale heatmap, interactive hover tooltips, local Cursor plan info, and optional live quota cards.
- **Agents**: read-only scan of local Skills, Rules, and MCP configurations (secrets redacted).
- **Settings**: one-click MCP & Agent Skill installer for Cursor, Claude Desktop, and Codex, plus per-provider quota fetch switches.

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

- [GitHub Repository](https://github.com/fandesfyf/session-hub)
- [GitHub Releases](https://github.com/fandesfyf/session-hub/releases/latest)
- [Changelog](CHANGELOG.md)
