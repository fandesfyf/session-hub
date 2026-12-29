---
layout: home
title: Session Hub
titleTemplate: false

hero:
  name: Session Hub
  text: 本地跨 CLI 会话中心
  tagline: MCP + shub CLI + VS Code / Cursor 插件 — 只读索引、全文搜索、零遥测。
  image:
    src: /icon.png
    alt: Session Hub
  actions:
    - theme: brand
      text: 快速上手
      link: /zh/guide
    - theme: alt
      text: GitHub
      link: https://github.com/fandesfyf/session-hub
    - theme: alt
      text: 发布页
      link: https://github.com/fandesfyf/session-hub/releases/latest

features:
  - title: 多数据源只读
    details: 索引 Cursor、Codex、Claude、Antigravity、Grok 等本地历史，不向源目录写入。
  - title: 全文秒搜
    details: SQLite FTS5 trigram 分词，中英文友好，quick/deep 与 @文件 时间线。
  - title: 7 个 MCP 工具
    details: list、search、get_context、get_session、grep、changes、file_sessions — stdio 或本地 HTTP。
  - title: 五平台实时配额
    details: 插件仪表板可选拉取官方配额，token 不落盘、不打印。
  - title: 隐私零遥测
    details: 数据默认在 ~/.local/share/session-hub/，无云账号、无分析上报。
---

## 演示

<PromoVideo />

## 快速安装

**环境：** Node.js `>=20.11.0 <23.0.0`（推荐 Node 22 LTS）。

```bash
npm install -g @session-hub/cli @session-hub/mcp-server
shub reindex --full
shub doctor
shub install-mcp --target cursor
shub install-skill --target cursor
```

插件 VSIX：从 [GitHub Releases](https://github.com/fandesfyf/session-hub/releases/latest) 下载后执行 `code --install-extension session-hub-*.vsix`。

更多文档：[快速使用](/zh/guide) · [安装部署](/zh/install) · [架构安全](/zh/architecture) · [功能清单](/zh/FEATURES)。