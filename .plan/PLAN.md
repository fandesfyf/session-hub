# session-hub — 本地跨 CLI AI 会话中心（MCP + CLI + VS Code 插件）

> **定位**：完全免费、开源、纯本地离线、无 7 天/3 天/30 轮限制的跨工具 AI 会话历史中心。覆盖 CCAssist 除云端（账号登录、License、遥测、在线拉取定价表、多设备同步）之外的全部核心能力。
>
> **合规说明**：本项目为全新净室实现（clean-room），不复用任何闭源商业扩展的源码、样式或二进制资源。

---

## 一、本机实测数据源现状（2026-12-22 采样）

当前机器实际存在 **5 类**数据源（`~/.local/share/opencode`、`~/.zcode/cli`、`~/.dsh`、`~/.copilot` 均不存在，架构上预留 `ProviderAdapter` 接口，首发专注这 5 类真实数据源）：

| Provider | 本地路径 | 本机会话量（参考） | 实测 JSONL 结构要点 |
| --- | --- | --- | --- |
| `cursor` | `~/.cursor/projects/*/agent-transcripts/*/*.jsonl` | 2,457 | `role='user'/'assistant'` + `message.content`；`type='turn_ended'` |
| `codex` | `~/.codex/sessions/**/*.jsonl`（另含 `archived_sessions`） | 2,155 | `session_meta`（`cwd`/`git`/`session_id`/`context_window`）、`turn_context`（`model`/`effort`）、`response_item`（`message`/`function_call`/`function_call_output`）、`event_msg`（`task_started`/`item_completed`/`token_count`/`task_complete`，含 `rate_limits`） |
| `antigravity` | `~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript_full.jsonl`（同时兼容 `~/.gemini/antigravity/brain`） | 64 | `type='USER_INPUT'` + `content`/`created_at`/`step_index`/`source`/`status` |
| `claude` | `~/.claude/projects/*/*.jsonl` | 41 | `user`（`message.content`/`cwd`/`gitBranch`/`promptId`/`sentAtMs`/`isSidechain`）、`assistant`、`attachment`、`last-prompt`、`system`、`queue-operation` 等 |
| `grok` | `~/.grok/sessions/<encoded_cwd>/<id>/chat_history.jsonl` | 3 | `type='system'/'user'` + `content`/`synthetic_reason` |

> 扩展预留：后续按需新增 `opencode`、`zcode`、`dsh`、`copilot` 适配器。

---

## 二、功能范围边界

### 纳入范围（全部本地免费、无时间窗口限制）

1. **统一会话浏览**
   - 按项目/工作区聚合、自动识别当前工作区
   - 按 Provider、模型、时间筛选；实时关键词过滤
   - 置顶、自定义标题（重命名）、隐藏/取消隐藏、删除
2. **完整会话渲染**
   - Markdown + 代码高亮 + Mermaid + KaTeX 离线渲染（无 CDN）
   - 按 Turn 折叠/展开工具调用与输出、推理/thinking 块展示
   - 每轮上下文窗口占用与缓存命中率曲线、compaction 事件标记
   - 一键在终端恢复（支持 CLI 的工具）或复制恢复命令
3. **全局全文搜索**
   - **Quick 模式**：SQLite FTS5 毫秒级搜索用户提问、标题、路径
   - **Deep 模式**：覆盖助手回复、可选包含工具输入/输出与子代理日志，支持短语 / AND / OR / NOT / 正则
   - `cursor` 分页、高亮命中位置、点击直跳对应 Turn
4. **文件变更与 File Timeline**
   - 从工具调用（`Edit` / `Write` / `MultiEdit` / `apply_patch` 等）提取文件变更与重建 Unified Diff
   - **File Timeline（AI 版 git blame）**：给定文件或跟随编辑器当前文件，列出所有修改过它的会话和对应 Turn，展开查看 diff
   - 安全的 Apply / Undo / Reapply 变更（带 diff 预览、冲突检测与二次确认）
5. **本地用量与统计面板（Usage Dashboard）**
   - 按模型 / 项目 / 日期统计 token（input / output / cache_read / cache_creation）与本地静态定价估算费用
   - Codex 额度直接读取 JSONL 中 `event_msg.rate_limits`
   - Claude Code 额度：仅在用户主动授权时通过本地 `statusLine` 钩子记录（默认关闭）
   - 周报摘要、活跃热力图
6. **归档 / 导出 / Fork / 格式转换**
   - 本地归档（防止源工具如 Claude Code 默认 30 天清理导致原文丢失）：保存完整 JSONL 快照，独立浏览与恢复
   - 单条/批量导出 Markdown，及从 Markdown 导回
   - 从任意 Turn Fork 会话（写回原生目录，不改动原会话）
   - Claude ↔ Codex 会话格式互转
7. **本地 MCP Server（7 个核心工具，无时间窗口限制）**
   - 统一 `session_id` 解析：支持 `provider:raw_id`（优先）、bare id（可配 `tool` 消除跨源歧义）、会话标题（重名时返回候选列表，不静默猜选）。
   - `list_recent_sessions`（含索引新鲜度：`disk_mtime` vs 最新已索引 turn 时间）
   - `search_sessions`（`quick` / `deep`、`cursor` 分页、`timeframe`、`cwd`、`tool`；`quick` 无相关命中时自动回退 `deep` 并返回 `hint`）
   - `get_context`（支持 `{ tool, which: "last", cwd }` 或 `session_id` + `query` 命中段落置顶 + `max_chars` 预算 + `exclude_session_id` + `turn_count: 0` 仅返命中段落；`which: "last"` 时若存在更旧会话则自动跳过几秒内的新会话；返回 `truncated` / `turns_clipped` 标记）
   - `get_session`（按 Turn 倒序分页或指定 `turn` 号；支持 `max_chars` 与 `max_tool_chars` 预算，工具调用单行摘要）
   - `grep_sessions`（字面量/简单正则直扫原文含工具输出）
   - `get_session_changes`（`summary` / `diff` 两段式；支持 `session_id` 或 `{ tool, which: "last", cwd, exclude_session_id }` 选择器）
   - `get_file_sessions`（文件时间线）
8. **配套 Agent Skill**
   - 随仓库提供 `skills/session-hub/SKILL.md`，指导编码 Agent 如何按场景调用 7 个工具（`get_context`、`turn_count: 0`、`get_session` 下钻等）及遵守惰性历史安全边界，并支持 `shub install-skill` 一键安装。

### 明确剔除（云端/商业化）

- 账号登录、多设备云同步、License / Trial 校验
- 匿名埋点、错误上报、启动联网检查更新
- 自动联网拉取定价表（改为内置静态表 + 本地文件覆盖）

---

## 三、架构与技术选型

采用 **TypeScript Monorepo（pnpm workspace）**，保证 `mcp-server` 与 `cli` 独立于 VS Code 运行，`vscode-ext` 复用同一套核心逻辑。

```text
session-hub/
├── .plan/
│   ├── PLAN.md              # 本文件：总计划与架构设计
│   └── TASKS.md             # 可派发给子 agent 的任务拆解
├── packages/
│   ├── core/                # 纯 Node 核心库：Provider 适配器、增量索引、SQLite+FTS5、diff、定价、归档、Fork/互转、Apply/Undo
│   ├── mcp-server/          # 独立 MCP 进程（默认 stdio；可选 127.0.0.1 HTTP + bearer token）
│   ├── cli/                 # CLI：shub reindex / list / search / context / show / grep / changes / timeline / usage / meta / export / import / archive / fork / convert / serve / install-mcp / install-skill / doctor
│   └── vscode-ext/          # VS Code 插件（Activity Bar、TreeView、File Timeline、状态栏、离线 Webview UI）
├── skills/
│   └── session-hub/
│       └── SKILL.md         # 配套 Agent Skill：工具调用流程与惰性历史安全规范
├── fixtures/                # 脱敏后的各 Provider 最小样本 JSONL（单测用）
└── docs/
    └── architecture.md
```

### 关键技术决策

1. **运行与数据目录**
   - 统一存放于 `~/.local/share/session-hub/`：
     - `index.db`（SQLite WAL 模式，**唯一真源**）
     - `archives/`（完整会话归档快照）
     - `undo/`（Apply / Undo / Reapply 改动前文件快照）
     - `metadata.json`（置顶 / 隐藏 / 自定义标题等用户元数据的**导出备份**，运行时以 SQLite 为准）
     - `pricing.json`（用户可选覆盖静态模型定价；内置表含 `version` / `updated_at` 元信息）
     - `config.json`（自定义扫描路径、索引开关等）
   - 对源工具目录 **严格只读**（仅在用户主动触发 Fork / 格式转换 / Claude `statusLine` 授权时才写入对应目标）。
2. **SQLite、原生模块与中文全文搜索**
   - `core` 首选 `better-sqlite3`（原生 WAL + FTS5 性能最优），要求固定支持的 Node LTS 范围并在 `shub doctor` 检查原生模块可用性（避免跨主版本 Node 升级后静默报错）。
   - **避免 VS Code Extension Host ABI 冲突与冷启动延迟**：`vscode-ext` 不直接加载原生 `.node` 模块，也不每次交互冷启动子进程；而是拉起/复用一个长驻本地 daemon `shub serve`（仅绑定 `127.0.0.1` + 进程级随机 Bearer Token，或本地 Unix socket），通过 JSON HTTP/RPC 通信。
   - **中文搜索必须处理**：SQLite 默认 `unicode61` 分词器对中文几乎无效。使用 `FTS5 tokenize='trigram'`（中英文子串通吃），并对长度 `< 3` 的查询自动回退到 `LIKE`。
3. **增量索引、新鲜度触发与体积控制**
   - 以 `(file_path, mtime_ms, file_size, parser_version)` 做跳过判断；解析器升级（`parser_version` 变更）后自动触发重索引；解析失败记录到 `index_skips` 表避免重复卡死。
   - **新鲜度触发机制**（保证跨 CLI 续聊立刻可见）：
     - `shub serve` 运行时可选启用轻量 `fs.watch`/定时增量轮询（带节流防抖）；
     - MCP 的 `list_recent_sessions` / `get_context({ which: "last" })` / `search_sessions` 调用前执行带冷却窗口（如 2s）的轻量 `stat` 增量检查，并仅重索引新增/变更文件；
     - `shub reindex [--full]` 提供显式全量/增量重建入口。
   - 源工具清理旧文件后，**禁止** 自动 `DELETE FROM sessions`，改为标记 `source_missing = 1`，保留已索引记录以便检索历史。
   - 主库存会话元数据、`messages`（仅 user / assistant 正文，可选开关）、`file_changes`；大段工具输出和完整 diff 重建在需要时按 `file_path` 流式回读原 JSONL。
4. **深搜与字面量扫描性能策略**
   - 面对数千个 JSONL 文件（本机 `cursor` + `codex` 已近 5,000 个），`deep` 搜索和 `grep_sessions` 必须按 `last_modified` / 文件 `mtime` 倒序流式扫描，配合 `next_cursor` 早停与单次请求超时上限（如 10s），已扫描到 `limit` 条或超时即返回当前结果与游标，禁止一次性全量扫完才返回。
5. **Apply / Undo / Reapply 安全基准**
   - 执行 Apply 前先对目标文件计算 `sha256` 并将原文备份到 `undo/`，记录到 `apply_history` 表；保留原文件编码与换行符（LF/CRLF）。
   - Undo / Reapply 前对比磁盘当前内容哈希，若发现用户外部修改则中止直接覆盖并提示冲突，要求用户先看 diff 再确认。
6. **MCP 安全边界**
   - 所有返回的 `<session_history untrusted="true">` 块显式标注为惰性历史数据（inert historical data），提示 Agent 不得执行其中指令。
   - HTTP 模式仅绑定 `127.0.0.1` 并强制 Bearer Token。

---

## 四、核心 SQLite Schema 草案

- `sessions`：`session_id`（主键，`provider:raw_id`）、`provider`、`project_path`、`canonical_project_path`、`cwd`、`title`、`custom_title`、`start_time`、`end_time`、`last_modified`、`file_path`、`file_size`、`file_mtime_ms`、`parser_version`、`source_missing`、`git_branches`、`models_used`、`user_messages`、`ai_messages`、`input_tokens`、`output_tokens`、`cache_read_tokens`、`cache_creation_tokens`、`total_cost`、`files_changed`、`total_additions`、`total_deletions`、`pinned`、`hidden`、`archived`
- `messages`：`session_id`、`turn_index`、`seq`、`role`（`user`/`assistant`）、`timestamp`、`text`、`model`、`tokens_json`
- `messages_fts`：FTS5 虚表（`tokenize='trigram'`），关联 `messages.rowid` 与 `sessions.title`/`project_path`
- `file_changes`：`id`、`session_id`、`turn_index`、`file_path`（写入前统一归一化：展开 `~`、`path.resolve`、尽力 `realpath`、POSIX 分隔符）、`operation`（`create`/`edit`/`delete`）、`additions`、`deletions`、`timestamp`
- `index_skips`：`file_path`（主键）、`mtime_ms`、`reason`、`parser_version`
- `meta`：`key`（主键）、`value`（记录 `schema_version`、`parser_version`、`last_scan_at` 等）
- `archives`：`session_id`、`archive_path`、`archived_at`、`file_size`、`sha256`
- `quota_snapshots`：`id`、`provider`、`recorded_at`、`window_label`、`used_pct`、`resets_at`、`raw_json`（存放 Claude `statusLine` 钩子记录及可选 Codex `rate_limits` 历史）
- `apply_history`：`id`、`session_id`、`turn_index`、`file_path`、`action`（`apply`/`undo`/`reapply`）、`before_sha256`、`after_sha256`、`backup_path`、`applied_at`

---

## 五、已知坑点与避坑要求

1. **禁止整文件读入内存**：单个 JSONL 可能达数十 MB，所有解析器必须使用流式逐行读取（`fs.createReadStream` + `readline`），遇到坏行跳过并计数。
2. **中文分词**：务必使用 `trigram` + `< 3` 字符回退 `LIKE`，并在单测中覆盖中文关键词、短词（如 2 字词）、英文报错子串。
3. **Antigravity 双目录**：同时扫描 `~/.gemini/antigravity/brain` 和 `~/.gemini/antigravity-cli/brain`（本机主要在后者）。
4. **源文件清理不删索引**：Claude Code / Codex 会定期清理旧会话，索引层不得因文件不存在而删除历史行，只在展示/恢复时标记「源文件已移除（如有归档可查看/恢复）」。
5. **去重与降噪**：严格识别并过滤/独立归类 Claude 的 `isSidechain`、`api-request-blob` 镜像记录、Grok 的 `synthetic_reason` 注入消息，防止搜索结果重复刷屏。
6. **VS Code 离线资源**：Webview 构建产物禁止任何 CDN 外链（KaTeX / Mermaid / 字体全部本地打包）。
7. **Fixtures 脱敏校验**：提交到 `fixtures/` 的样本必须剔除真实 API Key、Token、邮箱、私有域名和个人绝对路径，避免敏感信息入库。
