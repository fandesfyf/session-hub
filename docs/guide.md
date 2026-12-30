# Quick guide

Session Hub unifies local AI coding session history into one SQLite index on your machine. This page is a short entry point; full deployment steps are in the [installation guide](/install) (简体中文).

## Install CLI & MCP

```bash
npm install -g @session-hub/cli @session-hub/mcp-server
shub reindex --full
shub doctor
shub install-mcp --target cursor
shub install-skill --target cursor
```

Supported MCP install targets: `cursor`, `claude`, `codex`, `all`.

## VS Code / Cursor extension

| Channel | Link |
| --- | --- |
| **GitHub Releases (recommended today)** | [Latest release](https://github.com/fandesfyf/session-hub/releases/latest) — download `session-hub-*.vsix` |
| **npm** (`@session-hub/cli` ships `shub`; extension is VSIX-only for now) | — |
| **Open VSX** | Listing in progress — use Releases until published |

```bash
code --install-extension session-hub-0.1.6.vsix --force
# or
cursor --install-extension session-hub-0.1.6.vsix --force
```

Set `sessionHub.shubPath` if `shub` is not on the IDE's PATH, then reload the window.

## Everyday commands

```bash
shub list --limit 10
shub search "your query"
shub context --tool codex --which last
shub grep "MODULE_NOT_FOUND" --limit 5
shub timeline ./README.md
```

## Extension usage tips

- **Sessions**: group by workspace path (default), none, provider, or model; hover a row to copy its `cd '...' && <resume>` command.
- **Session detail**: switch between **Rendered** (Markdown + folded thinking) and **Raw** text; search inside a session with live highlight, `1 / N` counter, and `Enter` / `Shift+Enter` wrap-around navigation.
- **Dashboard**: switch `7d` / `30d` / `All` instantly (cached per timeframe); hover anywhere on the activity trend plot for detailed daily stats.
- **Settings**: view extension vs daemon version & build commit SHA, restart the background daemon, and install MCP + bundled Agent Skills.

## Built-in Agent Skills

`shub install-skill --target cursor|claude|codex|all` installs **all** bundled skills into `~/.cursor/skills/`, `~/.claude/skills/`, or `~/.codex/skills/`:

| Skill | Purpose | Typical prompt |
| --- | --- | --- |
| `session-hub` | Search and recover local cross-CLI session history via MCP, with `<session_history untrusted="true">` safety rules. | "Find the last Codex session in this repo and summarize what changed." |
| `session-handoff` | Distill a long session into **Context → Decisions → Changed Files → Pitfalls → Next Steps** for cross-CLI handoff or `.memory/`. | "Summarize our previous session into a handoff note under `.memory/`." |

## MCP Tools, Resources & Prompts

| Category | Name | Notes |
| --- | --- | --- |
| Read-only tools | `list_recent_sessions`, `search_sessions`, `get_context`, `get_session`, `grep_sessions`, `get_session_changes`, `get_file_sessions` | Default mode; no 7-day or 30-turn cap. |
| Precision filters | `model`, `tool_name`, `since`, `until`, `has_error` | Optional parameters on `search_sessions` and `grep_sessions`. |
| Export tool | `export_session_markdown` | Always registered; returns Markdown text (`output_path` requires write mode). |
| Opt-in write tools | `rename_session`, `pin_session`, `hide_session` | Registered only with `--enable-write-tools` or `SESSION_HUB_ENABLE_WRITE_TOOLS=1`; updates SQLite metadata only. |
| Resources | `session://recent`, `session://{session_id}/changes` | Use `encodeURIComponent(sessionId)` when the ID contains `:`. |
| Prompts | `resume-last-task`, `weekly-summary` | Reusable prompt templates wrapping historical data as untrusted. |

## Next steps

- [Installation & deployment (zh-CN)](/install)
- [Architecture & security (zh-CN)](/architecture)
- [Feature baseline for agents (zh-CN)](/FEATURES)
- [Changelog on GitHub](https://github.com/fandesfyf/session-hub/blob/main/CHANGELOG.md)