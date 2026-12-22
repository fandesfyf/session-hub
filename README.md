# session-hub

本地、离线、跨 CLI 的 AI 编码会话中心：**MCP 服务** + **CLI（`shub`）** + **VS Code / Cursor 插件**。

- 统一索引与浏览：`cursor`、`codex`、`claude`、`antigravity`（双目录）、`grok` 本地会话（预留 `opencode`、`zcode`、`dsh`、`copilot`）
- 无 7 天 / 3 天 / 30 轮等商业时间窗口限制
- 中文 + 英文全文搜索（SQLite FTS5 `trigram`，`< 3` 字自动回退 `LIKE`）
- 文件时间线（File Timeline）、Unified Diff 重建、归档导出/导回、Fork、Claude ↔ Codex 互转、用量统计
- 7 个 MCP 工具与 CCAssist 对齐（净室实现，独立 `stdio` 运行，不依赖 VS Code 常开）

## 状态

已完成 Wave 0–4 开发与自动化验收（23 个测试文件 / 89 条用例通过；本机实测全量只读索引 5,192 文件 / 5,083 会话，耗时 ~39.5s，无 7 天截断）。

详细文档：

- [安装、部署与插件接入指南](docs/install.md)（MCP、Skill、CLI、VS Code / Cursor 插件）
- [架构设计与安全边界](docs/architecture.md)
- [配套 Agent Skill](skills/session-hub/SKILL.md)
- [开发计划](.plan/PLAN.md) 与 [任务拆解](.plan/TASKS.md)

## 快速开始

```bash
# 1. 安装依赖并构建全部子包
pnpm install
pnpm build

# 2. 首次全量索引 & 健康检查
./packages/cli/bin/shub reindex --full
./packages/cli/bin/shub doctor

# 3. 预览并安装 MCP 与配套 Agent Skill（去掉 --dry-run 即正式写入）
./packages/cli/bin/shub install-mcp --target cursor --dry-run
./packages/cli/bin/shub install-skill --target cursor --dry-run
```

常用命令：

```bash
./packages/cli/bin/shub list --limit 10
./packages/cli/bin/shub search "关键词"
./packages/cli/bin/shub context --tool codex --which last
./packages/cli/bin/shub grep "MODULE_NOT_FOUND" --limit 5
./packages/cli/bin/shub timeline ./README.md
./packages/cli/bin/shub usage
```

## 仓库结构

```text
session-hub/
├── packages/
│   ├── core/          # 纯 Node 核心库：适配器、增量索引、SQLite+FTS5、diff、定价、归档、互转、Apply/Undo
│   ├── mcp-server/    # 独立 MCP Server（stdio + 可选 127.0.0.1 HTTP Bearer）
│   ├── cli/           # CLI 工具 shub + 长驻本地 daemon（shub serve）
│   └── vscode-ext/    # VS Code / Cursor 扩展宿主 + 离线 React Webview UI（webview-ui/）
├── skills/
│   └── session-hub/   # 配套 Agent Skill（SKILL.md）
├── fixtures/          # 脱敏最小测试样本
└── docs/              # 安装部署与架构文档
```

## 当前已知限制（待后续迭代）

- **Usage token 统计**：实测 `antigravity` 可正常汇总 token，`cursor` / `codex` 在 DB 汇总中的 token 仍为 `0`，待对齐字段映射。
- **Daemon 高级写路由**：`POST /convert` 与 `POST /apply` 目前返回 `501`；格式转换可先使用 CLI `shub convert`，UI 内直接 Apply/Undo 回写工作区待补全二次确认流。
- **Codex MCP 自动写入**：`shub install-mcp --target codex` 目前写入 `~/.codex/mcp.json`；若你的 Codex CLI 使用 `~/.codex/config.toml`，请按 [docs/install.md](docs/install.md) 手动添加 `[mcp_servers.session-hub]`。
- **插件打包**：`packages/vscode-ext` 目前已完成宿主与离线 UI 构建，尚未正式打包发布 `.vsix`，可先通过 F5 调试宿主加载或按文档手动打包测试。

## 许可

Apache-2.0（见根目录 [LICENSE](LICENSE)）。
