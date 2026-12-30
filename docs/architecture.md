# Architecture & Security Boundaries

## 1. Monorepo Layout

`session-hub` is a TypeScript pnpm workspace monorepo where core indexing, MCP, and CLI run independently of VS Code:

- **`packages/core`**: Pure Node library
  - `providers/`: Streaming read-only adapters for `cursor`, `codex`, `claude`, `antigravity`, and `grok` (reserved slots for `opencode`, `zcode`, `dsh`, `copilot`).
  - `db/`: `better-sqlite3` (WAL mode) + SQLite `FTS5` with `trigram` tokenizer (`LIKE` fallback for queries `< 3` chars).
  - `services/`: Path normalization, unified diff reconstruction, offline pricing table (`pricing.json` overrides), archive/export/import, fork/convert, and safe apply/undo.
  - `contracts/`: Shared Zod contracts for MCP, daemon HTTP, and Webview messages.
- **`packages/mcp-server`**: Standalone MCP server (`stdio` by default, optional `127.0.0.1` Streamable HTTP with Bearer auth).
- **`packages/cli`**: `shub` CLI and standalone background daemon (`shub serve --watch`).
- **`packages/vscode-ext`**: VS Code / Cursor extension
  - Extension host (`src/`): Communicates with `shub serve` over loopback HTTP; **never loads `better-sqlite3` directly**.
  - Offline React Webview UI (`webview-ui/`): Single bundled `dist/` with zero runtime CDN requests.

## 2. Local Data Directory

Default location: `~/.local/share/session-hub/` (override with `SESSION_HUB_DATA_DIR` or `SESSION_HUB_DB_PATH`):

- `index.db`: SQLite index database (single source of truth)
- `daemon.endpoint.json`: Active daemon port, PID, and Bearer token
- `debug.log`: Daemon lifecycle and diagnostic log
- `archives/`: Verified full JSONL snapshots (`sha256`)
- `undo/`: Backups created before apply/undo operations
- `pricing.json`: Optional offline model pricing overrides

## 3. Key Security Boundaries

1. **Strictly read-only on provider directories**: Indexing, search, timeline, export, and archiving never write to CLI session directories.
2. **Deletion-safe indexing**: Missing source files are flagged `source_missing = 1`; historical index entries remain readable.
3. **Untrusted-history isolation**: All historical text returned by `get_context` / resources / prompts is wrapped in `<session_history untrusted="true">` so old instructions are never executed as live commands.
4. **Loopback & zero telemetry**: No cloud account, no analytics, no automatic session upload. Both `shub serve` and optional MCP HTTP bind only to `127.0.0.1` with Bearer token authentication.
5. **Opt-in MCP write gate**: Metadata mutation tools (`rename_session`, `pin_session`, `hide_session`) and file export (`output_path`) are disabled by default and only modify SQLite metadata when enabled.
