# Installation & Deployment Guide

This guide covers installing `session-hub`, configuring the MCP server (`session-hub-mcp`), installing bundled Agent Skills, and setting up the VS Code / Cursor extension.

## 1. Prerequisites

- **Node.js**: `>=20.11.0 <23.0.0` (**Node 22 LTS recommended**). Newer majors (e.g. Node 24) may require compiling `better-sqlite3` from source.
- **pnpm**: `9.x` (for building from source: `corepack enable && corepack prepare pnpm@9.15.0 --activate`).
- **VS Code / Cursor**: `^1.95.0`.
- **OS**: Linux, macOS, or Windows.

## 2. Install CLI & MCP Server (npm)

```bash
npm install -g @session-hub/cli @session-hub/mcp-server

# First full read-only index and health check
shub reindex --full
shub doctor
```

By default, source CLI directories are accessed **strictly read-only**, and the index is stored under `~/.local/share/session-hub/index.db` (override with `SESSION_HUB_DATA_DIR` or `SESSION_HUB_DB_PATH`).

## 3. Build from Source

```bash
git clone https://github.com/fandesfyf/session-hub.git
cd session-hub
pnpm install
pnpm build

# Optional: symlink shub into PATH
ln -sf "$(pwd)/packages/cli/bin/shub" ~/.local/bin/shub
shub doctor
```

## 4. Register MCP Server

`session-hub-mcp` uses **`stdio` mode** by default.

```bash
# Preview changes without modifying config
shub install-mcp --target all --dry-run

# Register for a specific client
shub install-mcp --target cursor
shub install-mcp --target claude
shub install-mcp --target codex
```

Config file locations:
- **Cursor (Grok Build)**: `~/.cursor/mcp.json`
- **Claude Desktop**:
  - macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
  - Linux: `~/.config/Claude/claude_desktop_config.json`
  - Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- **Codex CLI**: `~/.codex/config.toml`

::: tip Optional write mode
By default, MCP is strictly read-only. To enable `rename_session`, `pin_session`, `hide_session`, and writing `output_path` in `export_session_markdown`, pass `--enable-write-tools` or set `SESSION_HUB_ENABLE_WRITE_TOOLS=1`. Only SQLite metadata is modified — never provider JSONL files.
:::

### Optional: Local HTTP Mode

```bash
export SESSION_HUB_MCP_TOKEN="$(openssl rand -hex 24)"
node packages/mcp-server/dist/index.js --http --port 39217
```

Binds strictly to `127.0.0.1` and requires `Authorization: Bearer <SESSION_HUB_MCP_TOKEN>`.

## 5. Install Bundled Agent Skills

```bash
# Preview
shub install-skill --target all --dry-run

# Install all bundled skills (session-hub, session-handoff)
shub install-skill --target cursor
shub install-skill --target claude
shub install-skill --target codex

# Install a single skill
shub install-skill --target cursor --skill session-handoff
```

See [Quick Guide](/guide) for the full list of skills and MCP tools.

## 6. VS Code / Cursor Extension

Download the latest `session-hub-*.vsix` from [GitHub Releases](https://github.com/fandesfyf/session-hub/releases/latest):

```bash
code --install-extension session-hub-0.1.7.vsix --force
# or
cursor --install-extension session-hub-0.1.7.vsix --force
```

To build, stop old daemons, and install from source:

```bash
pnpm install:ext
```

### Extension Settings

| Setting | Default | Description |
| --- | --- | --- |
| `sessionHub.shubPath` | `""` | Path to `shub` if not on the IDE's `PATH` |
| `sessionHub.autoRefresh` | `true` | Periodically refresh status bar indicators |
| `sessionHub.backgroundIndex` | `true` | Run incremental background indexing while idle |
| `sessionHub.maxLoadRatio` | `0.75` | Pause background indexing when 1m `loadavg / cores` exceeds this ratio |
| `sessionHub.sessionList.pageSize` | `0` | Initial list size (`0` = load up to `10,000`) |
| `sessionHub.quotaFetch.*` | `true` | Per-provider live quota pull toggles on the dashboard |

## 7. Common CLI Commands

All query commands support `--json`:

```bash
shub reindex [--full]                      # Incremental or full index
shub list [--tool X] [--cwd P] [--limit N] # List recent sessions
shub search <query> [--mode quick|deep]    # Full-text search (CJK & English)
shub context --tool codex --which last     # Distilled handoff block
shub show <session_id> [--turn N]          # Inspect session or turn
shub grep <pattern> [--limit N]            # Literal or /regex/ JSONL scan
shub changes <session_id> [--format diff]  # File change summary or unified diff
shub timeline <file>                       # Sessions that modified a file
shub usage                                 # Usage & cost summary
shub meta <session_id> --pin|--title "..." # Pin / hide / rename / delete
shub export <session_id> --out out.md      # Export Markdown
shub archive <session_id> [--verify]       # Full JSONL snapshot archive
shub doctor                                # Environment & DB health check
```

## 8. Troubleshooting

- **`shub` not found / daemon offline**: Ensure `shub` is installed globally or set `sessionHub.shubPath`, then check `~/.local/share/session-hub/debug.log`.
- **`better-sqlite3` ABI mismatch**: Run `pnpm rebuild better-sqlite3` or switch to Node 22 LTS.
- **Reset local index**: Remove `~/.local/share/session-hub/index.db*` and run `shub reindex --full`. Source CLI files and `archives/` are untouched.
