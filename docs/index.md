---
layout: home
title: Session Hub
titleTemplate: false

hero:
  name: Session Hub
  text: Local cross-CLI AI session hub
  tagline: MCP Server + shub CLI + VS Code / Cursor extension — read-only indexing, full-text search, zero telemetry.
  image:
    src: /icon.png
    alt: Session Hub
  actions:
    - theme: brand
      text: Get Started
      link: /guide
    - theme: alt
      text: Install
      link: /install
    - theme: alt
      text: Releases
      link: https://github.com/fandesfyf/session-hub/releases/latest

features:
  - icon: 📚
    title: Multi-source read-only
    details: Index local history from Cursor, Codex, Claude Code, Antigravity, and Grok — never modify source session directories.
  - icon: ⚡
    title: Instant full-text search
    details: SQLite FTS5 trigram tokenizer with CJK support, quick/deep modes, precision filters, and @file timelines.
  - icon: 🔌
    title: MCP tools, resources & prompts
    details: 7 read-only tools, optional write-gated metadata tools, session:// resources, and reusable handoff prompts.
  - icon: 🧠
    title: Built-in Agent Skills
    details: Ships session-hub and session-handoff skills — installed in one command across Cursor, Claude, and Codex.
  - icon: 📊
    title: Usage & live quota dashboard
    details: Cached 7d/30d/all analytics, log-scale heatmap, trend tooltips, and optional official quota pull for five platforms.
  - icon: 🔒
    title: Privacy by default
    details: Stored locally under ~/.local/share/session-hub/. No cloud account, no analytics, and untrusted-history isolation.
---

<div class="sh-home-section">

## Quick install

Requirements: Node.js `>=20.11.0 <23.0.0` (Node 22 LTS recommended).

```bash
npm install -g @session-hub/cli @session-hub/mcp-server
shub reindex --full
shub doctor
shub install-mcp --target cursor
shub install-skill --target cursor
```

## Explore docs

<div class="sh-card-grid">
  <a class="sh-link-card" href="./guide">
    <strong>Quick Guide</strong>
    <span>Extension tips, MCP tools, write gate, Resources/Prompts, and bundled Skills.</span>
  </a>
  <a class="sh-link-card" href="./install">
    <strong>Installation (zh-CN)</strong>
    <span>Step-by-step npm, VSIX, daemon, and IDE integration deployment.</span>
  </a>
  <a class="sh-link-card" href="./architecture">
    <strong>Architecture (zh-CN)</strong>
    <span>Daemon design, SQLite FTS5 indexing, and security boundaries.</span>
  </a>
  <a class="sh-link-card" href="./FEATURES">
    <strong>Feature Baseline (zh-CN)</strong>
    <span>Complete feature matrix and regression checklist.</span>
  </a>
</div>

</div>
