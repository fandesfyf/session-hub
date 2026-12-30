# 架构设计与安全边界

## 1. 模块分层

`session-hub` 采用 TypeScript Monorepo（`pnpm workspace`），确保核心逻辑、MCP 服务与 CLI 均独立于 VS Code 运行：

- **`packages/core`**：纯 Node 核心库
  - `providers/`：5 个首发只读流式适配器（`cursor`、`codex`、`claude`、`antigravity`、`grok`），统一实现 `ProviderAdapter`；预留 `opencode`、`zcode`、`dsh`、`copilot`。
  - `db/`：`better-sqlite3`（WAL 模式）+ `FTS5 tokenize='trigram'`（`< 3` 字符自动回退 `LIKE`）+ `index_skips` + `quota_snapshots` + `apply_history` + `archives`。
  - `services/`：路径归一化、Unified Diff 重建、本地静态定价表（可被 `pricing.json` 覆盖）、归档/Markdown 导入导出、Fork/互转、带哈希冲突检测的 Apply/Undo/Reapply。
  - `indexer.ts`：统一增量扫描调度器。
  - `contracts/`：`mcp.ts`、`daemon.ts`、`webview.ts` 三套 Zod 共享契约（wire 层使用 `snake_case`，域模型使用 `camelCase`）。
- **`packages/mcp-server`**：独立 MCP 服务（默认 `stdio`，可选仅绑 `127.0.0.1` 的 Streamable HTTP + Bearer Token），实现 7 个对齐 CCAssist 的工具。
- **`packages/cli`**：`shub` 命令行工具 + 长驻本地 daemon（`shub serve --port --token [--watch]`），全部查询/管理命令支持 `--json`（参数校验失败同样输出 JSON 错误）。Daemon 对畸形 JSON / 非法查询参数返回 `400`，缺失会话返回 `404`。
- **`packages/vscode-ext`**：VS Code / Cursor 插件
  - 扩展宿主（`src/`）：通过拉起/复用 `shub serve` 的 loopback HTTP API 通信，**不直接加载 `better-sqlite3`**，避免 Extension Host 原生模块 ABI 冲突。
  - 离线 Webview UI（`webview-ui/`）：React + Vite 单目录 `dist/`，相对路径资源，零外链 CDN。

## 2. 本地数据目录

默认位于 `~/.local/share/session-hub/`（可用 `SESSION_HUB_DATA_DIR` 或 `SESSION_HUB_DB_PATH` 覆盖）：

- `index.db`：SQLite 索引数据库（唯一真源）
- `archives/`：完整会话 JSONL 快照（含 `sha256` 校验）
- `undo/`：Apply / Undo / Reapply 操作前的文件原文备份
- `metadata.json`：用户元数据（置顶/隐藏/自定义标题）的可选导出备份
- `pricing.json`：可选自定义模型单价覆盖表
- `config.json`：可选扫描路径等配置

## 3. 关键设计与安全边界

1. **源目录严格只读**：索引、搜索、时间线、导出、归档均只读扫描各 CLI 原始会话目录；只有用户主动执行 Fork、格式转换或授权记录 Claude `statusLine` 额度时才写入对应目标。
2. **源文件清理不删索引**：旧会话文件从磁盘消失后，仅标记 `source_missing = 1`，保留历史索引记录；如有归档仍可查看和恢复。
3. **惰性历史安全包装**：MCP `get_context` / `get_session` 返回的会话历史统一包裹 `<session_history untrusted="true">` 与安全提示，防止历史文本中的旧指令被当成当前指令执行。
4. **纯本地、零外网**：无账号、无 License、无遥测、无启动检查更新；MCP HTTP 与 `shub serve` 仅绑定 `127.0.0.1` 并强制 Bearer Token；Webview CSP 禁止外网请求。
5. **长会话与大目录保护**：所有 JSONL 解析器均使用流式逐行读取（`createReadStream` + `readline`），遇到损坏行跳过并计数；`deep` 搜索和 `grep_sessions` 按 `mtime` 倒序流式扫描并支持早停与游标分页。
