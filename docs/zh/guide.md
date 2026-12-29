# 快速使用

`session-hub` 把多个 AI 编码工具的本地会话统一到本机 SQLite 索引中。下文是常用入口；完整步骤见 [安装与部署指南](/zh/install)。

## 安装 CLI 与 MCP

```bash
npm install -g @session-hub/cli @session-hub/mcp-server
shub reindex --full
shub doctor
shub install-mcp --target cursor
shub install-skill --target cursor
```

`shub install-mcp --target` 支持：`cursor`、`claude`、`codex`、`all`。

## VS Code / Cursor 插件

| 渠道 | 说明 |
| --- | --- |
| **GitHub Releases（当前推荐）** | [最新发布](https://github.com/fandesfyf/session-hub/releases/latest) 下载 `session-hub-*.vsix` |
| **npm** | CLI / MCP 见 `@session-hub/cli`；插件仍以 VSIX 分发 |
| **Open VSX** | 上架进行中，发布前请用 Releases |

```bash
code --install-extension session-hub-0.1.5.vsix --force
# 或
cursor --install-extension session-hub-0.1.5.vsix --force
```

若 IDE 进程找不到 `shub`，在设置里配置 `sessionHub.shubPath` 后 **Reload Window**。

## 常用命令

```bash
shub list --limit 10
shub search "关键词"
shub context --tool codex --which last
shub grep "MODULE_NOT_FOUND" --limit 5
shub timeline ./README.md
```

## 延伸阅读

- [架构设计与安全边界](/zh/architecture)
- [功能清单与防回归基线](/zh/FEATURES)
- [更新日志](https://github.com/fandesfyf/session-hub/blob/main/CHANGELOG.md)