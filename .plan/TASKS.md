# session-hub — 子 Agent 任务拆解与派发计划

> 使用说明：按 **Wave 0 → Wave 4** 顺序推进。同一波次内标为「可并行」的任务修改不同目录、无文件冲突，可同时派发；有依赖关系的任务必须等前置波次验收后再启动。每个任务结束后需跑通对应的构建与测试命令。

---

## Wave 0：脚手架与契约锁定（串行）

### T0 — 初始化 Monorepo 与共享类型契约
- **依赖**：无
- **并行性**：串行（所有后续任务依赖）
- **改动范围**：
  - 根配置：`package.json`、`pnpm-workspace.yaml`、`tsconfig.base.json`、`.gitignore`
  - 子包骨架：`packages/core`、`packages/mcp-server`、`packages/cli`、`packages/vscode-ext`
  - 共享类型：`packages/core/src/types.ts`（定义 `ProviderId`、`NormalizedSession`、`NormalizedTurn`、`NormalizedMessage`、`ToolCallRecord`、`FileChangeRecord`、`McpToolContracts`）
  - 测试与检查：`vitest`、`eslint` 基础配置
- **验收标准**：
  - `pnpm install && pnpm build && pnpm test` 全部通过
  - `git init` 并完成首个干净基线提交（提交按类型划分）

---

## Wave 1：核心数据层（T1-A / T1-B / T1-C / T1-D 可并行）

### T1-A — SQLite 存储层与增量索引引擎
- **依赖**：T0
- **并行性**：可与 T1-B / T1-C / T1-D 并行
- **改动范围**：`packages/core/src/db/*`
- **实现要点**：
  - 实现 `PLAN.md` 第四节的 Schema 建表与版本迁移
  - WAL 模式 + 并发安全初始化（`~/.local/share/session-hub/index.db`，支持通过参数或环境变量覆盖测试路径）
  - `messages_fts` 使用 `tokenize='trigram'`；搜索长度 `< 3` 的关键词自动回退 `LIKE`
  - 增量扫描：按 `(file_path, mtime_ms, file_size)` 跳过未变化文件；坏文件写入 `index_skips`
  - 源文件消失时保留历史索引，仅标记可用状态
- **验收标准**：
  - 单测覆盖：建表与迁移、增量跳过、文件变更重索引、中文/2 字短词/英文子串检索、源文件缺失降级

### T1-B — Provider 适配器：`cursor` + `codex`
- **依赖**：T0
- **并行性**：可与 T1-A / T1-C / T1-D 并行
- **改动范围**：`packages/core/src/providers/{base,cursor,codex}.ts`、`fixtures/{cursor,codex}/*`
- **实现要点**：
  - 流式逐行读取（禁止整文件 `readFileSync`），容错跳过损坏 JSON 行
  - `cursor`：解析 `~/.cursor/projects/*/agent-transcripts/*/*.jsonl`，提取 `user`/`assistant` 与 `turn_ended`
  - `codex`：解析 `~/.codex/sessions/**/*.jsonl` 与 `archived_sessions`，提取 `session_meta`（`cwd`/`git`/`session_id`/`context_window`）、`turn_context`（`model`/`effort`）、`response_item`（`message`/`function_call`/`function_call_output`）、`event_msg`（`token_count`/`rate_limits`/`task_complete`）
  - 提取工具调用与文件变更候选记录，生成 native resume 命令
- **验收标准**：
  - 脱敏 fixture 单测全部通过
  - 对本机 `~/.cursor/projects` 与 `~/.codex/sessions` 执行只读 dry-run 抽样统计无未捕获异常

### T1-C — Provider 适配器：`claude` + `antigravity` + `grok`
- **依赖**：T0
- **并行性**：可与 T1-A / T1-B / T1-D 并行
- **改动范围**：`packages/core/src/providers/{claude,antigravity,grok}.ts`、`fixtures/{claude,antigravity,grok}/*`
- **实现要点**：
  - 流式逐行读取，容错跳过坏行
  - `claude`：解析 `~/.claude/projects/*/*.jsonl`，去重并过滤 `isSidechain` 与 `api-request-blob` 镜像记录，提取 `cwd`/`gitBranch`/token/工具调用
  - `antigravity`：同时支持 `~/.gemini/antigravity/brain` 与 `~/.gemini/antigravity-cli/brain` 下的 `transcript_full.jsonl`
  - `grok`：解析 `~/.grok/sessions/<encoded_cwd>/<id>/chat_history.jsonl`，解码 `cwd`、过滤 `synthetic_reason` 注入内容
- **验收标准**：
  - 脱敏 fixture 单测全部通过
  - 对本机 3 类真实目录执行只读 dry-run 抽样统计无未捕获异常

### T1-D — Diff 重建、本地定价、归档、导出与 Fork/互转
- **依赖**：T0
- **并行性**：可与 T1-A / T1-B / T1-C 并行
- **改动范围**：`packages/core/src/services/{diff,pricing,archive,convert}.ts`
- **实现要点**：
  - `diff.ts`：从 `Edit`/`Write`/`MultiEdit`/`apply_patch` 等工具调用重建 Unified Diff，统计 `+/-` 行数
  - `pricing.ts`：内置静态模型单价表 + 支持用户 `~/.local/share/session-hub/pricing.json` 覆盖
  - `archive.ts`：保存完整 JSONL 快照到 `archives/`（含 sha256 校验）、恢复、单条/批量 Markdown 导出与导回
  - `convert.ts`：从指定 Turn Fork 新会话、基础的 Claude ↔ Codex 格式互转
- **验收标准**：
  - 单测覆盖：diff 重建、费用计算与自定义覆盖、归档往返与校验、Markdown 导出/导入往返、Fork 输出结构

---

## Wave 2：服务层与 CLI（依赖 Wave 1；T2-A / T2-B 可并行）

### T2-A — 独立 MCP Server（`packages/mcp-server`）
- **依赖**：T1-A、T1-B、T1-C、T1-D
- **并行性**：可与 T2-B 并行
- **改动范围**：`packages/mcp-server/*`
- **实现要点**：
  - 基于 `@modelcontextprotocol/sdk`，默认 `stdio` 模式（不依赖 VS Code 常开），可选 `--http --port`（仅绑定 `127.0.0.1` + Bearer Token）
  - 完整实现 7 个工具，无任何时间窗口限制：
    1. `list_recent_sessions`
    2. `search_sessions`（`quick` / `deep`、`cursor` 分页、`timeframe`、`cwd`、`tool`）
    3. `get_context`（支持 `which: "last"`、`exclude_session_id`、`query` 命中段落置顶、`max_chars` 预算）
    4. `get_session`（按 Turn 倒序分页或指定 `turn` 号）
    5. `grep_sessions`（直扫原始 JSONL，含工具输出）
    6. `get_session_changes`（`summary` / `diff` 两段式）
    7. `get_file_sessions`（文件时间线）
  - 返回块统一包裹 `<session_history untrusted="true">` 安全提示
- **验收标准**：
  - 集成测试逐个调用 7 个工具，验证参数边界、分页、`max_chars` 截断、无 7 天限制

### T2-B — CLI 工具 `shub`（`packages/cli`）
- **依赖**：T1-A、T1-B、T1-C、T1-D
- **并行性**：可与 T2-A 并行
- **改动范围**：`packages/cli/*`
- **实现要点**：
  - 提供子命令：`shub reindex [--full]`、`shub list`、`shub search`、`shub show`、`shub grep`、`shub export`、`shub archive`、`shub doctor`
  - 支持 `--json` 输出，便于脚本和 `vscode-ext` 调用（彻底规避 Extension Host 原生模块 ABI 冲突）
  - `shub doctor` 输出各目录存在性、会话数、DB 体积、跳过文件数与索引健康状态
- **验收标准**：
  - 对本机 5 个真实目录完成全量 `shub reindex`，验证耗时、搜索延迟（毫秒级）及中文关键词召回率

---

## Wave 3：VS Code 插件（依赖 Wave 2；T3-A / T3-B 按目录并行或串行）

### T3-A — 扩展宿主层（`packages/vscode-ext/src/*`）
- **依赖**：T2-B（通过子进程/JSON 通信调用 `shub`，不直接加载原生 SQLite）
- **并行性**：可与 T3-B 并行（约定好 Webview postMessage 协议后）
- **改动范围**：`packages/vscode-ext/src/*`、`packages/vscode-ext/package.json`
- **实现要点**：
  - Activity Bar 图标与侧边栏 TreeView：按项目/时间分组、当前工作区置顶、模型/工具筛选、置顶/重命名/隐藏/删除
  - File Timeline 视图：自动跟随当前激活编辑器文件，显示改过该文件的所有会话与 Turn
  - 状态栏额度指示：读取 Codex `rate_limits`（Claude 额度仅在用户手动点击授权后配置 `statusLine`）
  - 一键终端 Resume / Copy Command / 导出 Markdown / 归档 / 写入 MCP 配置（Cursor / Claude / Codex）
  - 安全的 Apply / Undo / Reapply（先开 diff 预览并要求二次确认）
- **验收标准**：
  - 打包 `.vsix` 在 Cursor / VS Code 中加载无报错，能浏览全年会话、触发 File Timeline 和终端恢复

### T3-B — 离线 Webview UI（`packages/vscode-ext/webview-ui/*`）
- **依赖**：T0（消息协议）；联调依赖 T3-A
- **并行性**：可与 T3-A 并行开发
- **改动范围**：`packages/vscode-ext/webview-ui/*`
- **实现要点**：
  - React + Vite 构建单目录离线资源，**严禁任何 CDN 外链**
  - 4 个核心视图：
    1. **会话详情页**：Turn 折叠、Markdown + 代码高亮 + Mermaid + KaTeX 离线渲染、上下文曲线
    2. **全文搜索页**：Quick / Deep 切换、筛选器、匹配高亮直跳 Turn
    3. **文件变更 & Diff Review 页**：单栏 / 双栏 diff
    4. **用量 Dashboard**：按模型 / 项目 / 日期统计、活跃热力图、周报对比
- **验收标准**：
  - `vite build` 成功，CSP 严格禁止外网请求，长会话（>100 turns）滚动与切换流畅

---

## Wave 4：端到端验收与压测（串行）

### T4 — 实机数据联调与性能验收
- **依赖**：T2-A、T2-B、T3-A、T3-B
- **验收清单**：
  - [ ] 本机 5 类真实目录全部索引成功，时间跨度覆盖 2026-01 至今（无 7 天截断）
  - [ ] 中文关键词、2 字短词、英文报错子串、`grep_sessions` 工具输出、`get_file_sessions` 全部召回正常
  - [ ] 在 Cursor MCP 中接入 `session-hub`（`stdio`），实测跨工具续聊 `get_context({ tool: "codex", which: "last" })`
  - [ ] 安装 `.vsix` 实测侧边栏列表、搜索、Diff Review、Dashboard、File Timeline、终端恢复
  - [ ] 检查全量索引/增量刷新耗时、内存峰值，并抓包/检查确认零外网请求
