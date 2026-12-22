# session-hub

本地、离线、跨 CLI 的 AI 编码会话中心：**MCP 服务** + **CLI（`shub`）** + **VS Code / Cursor 插件**。

- 统一索引与浏览：Claude Code、Codex、Cursor、Antigravity、Grok 等本地会话（后续可扩展更多 Provider）
- 无 7 天 / 3 天 / 30 轮等商业时间窗口限制
- 全文搜索、文件时间线、变更 diff、归档导出、用量统计
- MCP 工具与 CCAssist 对齐（净室实现，非闭源扩展衍生）

设计与任务拆解见 [.plan/PLAN.md](.plan/PLAN.md) 与 [.plan/TASKS.md](.plan/TASKS.md)。

## 状态

仓库初始化阶段：计划文档已就绪，代码实现按 Wave 0 起逐步落地。

## 许可

Apache-2.0 或 MIT（实现阶段在根目录添加 `LICENSE` 后为准）。