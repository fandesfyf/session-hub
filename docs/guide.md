# Quick guide

Session Hub unifies local AI coding session history into one SQLite index on your machine. This page is a short entry point; full deployment steps are in the [installation guide](/zh/install) (简体中文).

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
code --install-extension session-hub-0.1.4.vsix --force
# or
cursor --install-extension session-hub-0.1.4.vsix --force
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

## Next steps

- [Architecture & security](/zh/architecture)
- [Feature baseline for agents](/zh/FEATURES)
- [Changelog on GitHub](https://github.com/fandesfyf/session-hub/blob/main/CHANGELOG.md)