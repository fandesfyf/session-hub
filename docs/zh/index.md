---
layout: home
title: Session Hub
titleTemplate: false

hero:
  name: Session Hub
  text: 本地跨 CLI 会话中心
  tagline: MCP 服务 + shub CLI + VS Code / Cursor 插件 — 只读索引、全文秒搜、零遥测上报。
  image:
    src: /icon.png
    alt: Session Hub
  actions:
    - theme: brand
      text: 快速上手
      link: /zh/guide
    - theme: alt
      text: 安装部署
      link: /install
    - theme: alt
      text: 下载发布版
      link: https://github.com/fandesfyf/session-hub/releases/latest

features:
  - icon: 📚
    title: 多数据源只读
    details: 统一索引 Cursor、Codex、Claude Code、Antigravity、Grok 本地历史，严格只读不碰源目录。
  - icon: ⚡
    title: 全文秒搜
    details: SQLite FTS5 trigram 分词，中英文友好，支持 quick/deep 双模式、多维过滤与 @文件 时间线。
  - icon: 🔌
    title: MCP 工具与资源
    details: 7 个只读工具、默认关闭的元数据管理写工具，以及 session:// Resources 与 Prompts。
  - icon: 🧠
    title: 内置 Agent Skills
    details: 自带 session-hub 与 session-handoff 两个 Skill，一条命令同步到 Cursor / Claude / Codex。
  - icon: 📊
    title: 用量与五平台配额
    details: 7 天 / 30 天 / 全部缓存秒切，对数热力图、活跃趋势全图悬浮提示与官方配额卡片。
  - icon: 🔒
    title: 隐私零遥测
    details: 数据默认存于 ~/.local/share/session-hub/，无云账号、无上报，历史块带 untrusted 隔离。
---

<div class="sh-home-section">

## 演示

<div class="sh-video-frame">
  <PromoVideo />
</div>

## 快速安装

环境要求：Node.js `>=20.11.0 <23.0.0`（推荐 Node 22 LTS）。

```bash
npm install -g @session-hub/cli @session-hub/mcp-server
shub reindex --full
shub doctor
shub install-mcp --target cursor
shub install-skill --target cursor
```

## 文档导航

<div class="sh-card-grid">
  <a class="sh-link-card" href="../zh/guide">
    <strong>快速使用</strong>
    <span>插件使用要点、MCP 工具/过滤/写入门控、Resources/Prompts 与 Skills 列表。</span>
  </a>
  <a class="sh-link-card" href="../install">
    <strong>安装与部署</strong>
    <span>npm、VSIX、后台守护进程与多平台接入完整步骤。</span>
  </a>
  <a class="sh-link-card" href="../architecture">
    <strong>架构与安全边界</strong>
    <span>独立 daemon、增量索引、SQLite FTS5 与只读安全设计。</span>
  </a>
  <a class="sh-link-card" href="../FEATURES">
    <strong>功能清单与基线</strong>
    <span>核心功能矩阵与防回归说明。</span>
  </a>
</div>

</div>
