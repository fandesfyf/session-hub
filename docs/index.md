---
layout: home
title: Session Hub
titleTemplate: false

hero:
  name: Session Hub
  text: Local cross-CLI AI session hub
  tagline: MCP + shub CLI + VS Code / Cursor extension — read-only indexing, full-text search, zero telemetry.
  image:
    src: /icon.png
    alt: Session Hub
  actions:
    - theme: brand
      text: Get Started
      link: /guide
    - theme: alt
      text: GitHub
      link: https://github.com/fandesfyf/session-hub
    - theme: alt
      text: Releases
      link: https://github.com/fandesfyf/session-hub/releases/latest

features:
  - title: Multi-source read-only
    details: Index local history from Cursor, Codex, Claude, Antigravity, Grok, and more — never write to source session dirs.
  - title: Instant full-text search
    details: SQLite FTS5 with trigram tokenizer, CJK-friendly, quick/deep modes, and @file timelines.
  - title: 7 MCP tools
    details: list, search, get_context, get_session, grep, changes, and file_sessions — stdio or local HTTP Bearer.
  - title: Live quota cards
    details: Optional refresh for five platforms from the VS Code dashboard — tokens never logged or persisted.
  - title: Privacy by default
    details: Data stays under ~/.local/share/session-hub/. No cloud account, no analytics, no session upload.
---

## Quick install

**Requirements:** Node.js `>=20.11.0 <23.0.0` (Node 22 LTS recommended).

```bash
npm install -g @session-hub/cli @session-hub/mcp-server
shub reindex --full
shub doctor
shub install-mcp --target cursor
shub install-skill --target cursor
```

Extension VSIX: download from [GitHub Releases](https://github.com/fandesfyf/session-hub/releases/latest) and install with `code --install-extension session-hub-*.vsix`.

Detailed guides (简体中文): [Installation](/zh/install) · [Architecture](/zh/architecture) · [Features](/zh/FEATURES).