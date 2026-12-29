# Session Hub 功能清单与防回归基线

> 改代码前请先核对本节：每项列出**功能点**、**关键文件**与**不可破坏的约束**。简明中文为主。

## 1. 多源只读索引与后台守护进程

| 功能点 | 关键文件 | 不可破坏约束 |
| --- | --- | --- |
| 五平台原生 Provider 适配（cursor / codex / claude / antigravity / grok） | `packages/core/src/providers/*`, `packages/core/src/indexer.ts` | 源会话目录**只读**；损坏 JSONL 行跳过计数，不中断全量索引 |
| `shub serve --watch` 独立常驻 | `packages/cli/src/cli.ts`, `packages/cli/src/lib/daemon-server.ts`, `packages/vscode-ext/src/daemon-client.ts` | **默认不带 `--parent-pid`**；`detached: true`，**不随 IDE 窗口关闭而退出** |
| stdin EOF 退出条件 | `packages/cli/src/cli.ts` | 仅在显式传入 `--parent-pid` 时，stdin EOF 才结束 daemon |
| `daemon.endpoint.json` 复用与重连 | `packages/core/src/daemon-endpoint.ts`, `packages/vscode-ext/src/daemon-client.ts` | 端口/token 失效时客户端**自动重读 endpoint 并重连**；`/health` 超时不误杀仍存活的 daemon |
| `fs.watch` 单文件快路径 | `packages/cli/src/lib/bg-indexer.ts` | 单文件变更走 dirty 队列；**忽略** `mcps/`、`terminals/`、`assets/`、`~staging` 及 `.tmp`/`.lock` |
| 5 分钟兜底轮询 | `packages/cli/src/lib/bg-indexer.ts` | 默认 `SESSION_HUB_BG_INTERVAL_MS=300_000`（5m）全量 watch 续扫 |
| 多窗口 `data_revision` 静默同步 | `packages/core/src/contracts/daemon.ts`, `packages/cli/src/lib/daemon-server.ts`, `packages/vscode-ext/src/webview/message-host.ts` | 索引写入递增 `data_revision`；Webview 对比 revision 后**静默刷新列表**，不打断当前详情 |
| 异步配额子进程 + 去重 | `packages/cli/src/lib/daemon-server.ts`, `packages/vscode-ext/src/daemon-client.ts` | 配额 CLI 用异步 `execFile`；`POST /quota/refresh` **in-flight 去重**，避免并发风暴 |

## 2. 会话列表

| 功能点 | 关键文件 | 不可破坏约束 |
| --- | --- | --- |
| 默认全量加载（上限 10,000） | `packages/vscode-ext/webview-ui/src/App.tsx`, `message-host.ts` | 首屏 list 请求带上限；超出需分页或筛选，不可无声截断无提示 |
| 侧栏边打字边搜正文 | `SessionsView.tsx`, `merge-session-search-results.ts` | `search/preview` **`quick`** 模式；**180ms** 防抖；`useDeferredValue` 清空查询时不卡 UI |
| 可搜索项目下拉 | `SessionsView.tsx`, `shell.css` | `type="text"` 单清除按钮；当前选中项**置顶** |
| 分组头单行左对齐 | `SessionsView.tsx` | 文件夹名 + `~` 缩写路径 + 会话数 + 复制路径按钮 |
| 8 种排序/显示菜单 | `SessionsView.tsx`, `i18n.ts` | 日期 / 消息数 / 改动文件数 / 文件大小、紧凑行、在编辑器打开等组合保持可用 |
| 相对时间 + 圆点 | `session-meta.ts`, `shell.css` | 悬停**不抖行**（避免布局位移） |
| 切回 Tab 保留状态 | `App.tsx`, `shell.css` (`.sessions-tab-host`) | 列表/滚动/筛选在 Tab 切换后仍保留，靠 `aria-hidden` 挂载而非卸载 |

## 3. 会话详情

| 功能点 | 关键文件 | 不可破坏约束 |
| --- | --- | --- |
| 固定顶栏 + 仅 `.chat-thread` 滚动 | `SessionDetailView.tsx`, `shell.css` | 顶栏与底栏 sticky；正文区独立滚动 |
| 侧栏与主面板均有 `← 返回` | `SessionDetailView.tsx`, `SessionsView.tsx` | `embedded` 与全页模式都要能返回列表 |
| 切换防串会话 | `App.tsx` (`requestId`, `activeSessionIdRef`), `SessionDetailView` `key={sessionId}` | 过期响应不得覆盖新会话；切换时立即清空旧详情态 |
| 顶栏元信息 | `session-detail-meta.ts`, `SessionDetailView.tsx` | 展示模型名、消息数、改动、时长、Token 等；无数据项省略，不填假 `—`（时间戳无则整条不渲染） |
| Markdown 渲染 | `markdown.tsx` | 支持 `h1–h6`、嵌套列表、**安全外链**（`rel`/`target`） |
| Antigravity 展示 | `assistant-display.ts`, `turn-display.ts`, `SessionDetailView.tsx` | `PLANNER_RESPONSE.content` 还原；`[thinking]…[/thinking]` **闭合才可折叠** |
| 连续中间态 | `turn-display.ts` | 合并为 `▸ 工作了 xx` 折叠块 |
| Resume | `message-host.ts`, bridge | Antigravity **`agy --resume`**；其它 CLI 对应 resume / 复制命令 |
| 消息内搜索 | `SessionDetailView.tsx` | **仅**「搜索消息…」单行，占满宽；**无**「所有文件」下拉 |
| 底部用量条 | `session-detail-meta.ts`, `SessionDetailView.tsx` | 有快照：`used / window · 缓存 Y% · $ · N 轮`；否则 `累计 X · …`；有 turn token 时 **SVG sparkline** |
| 可展开改动文件条 | `aggregate-file-changes.ts`, `SessionDetailView.tsx` | 按 `file_path` **去重聚合**；`+`/`-` 着色；`CREATED`/`UPDATED`/`DELETED`；点击行打开该文件 diff |

## 4. 仪表盘

| 功能点 | 关键文件 | 不可破坏约束 |
| --- | --- | --- |
| 默认 30 天 | `DashboardView.tsx` | `7d / 30d / all` 三档可切换，默认 **30d** |
| 对数分档热力图 | `DashboardView.tsx`, `ActivityTrendChart.tsx` | 活动强度对数分档，非线性挤压 |
| 自定义悬停浮层 | `DashboardView.tsx`, `shell.css` | 热力格 hover 展示明细，不依赖浏览器 title |
| 按模型 Top 8 折叠 | `DashboardView.tsx` | 超过 8 个模型可展开/收起 |
| 套餐与额度单列 | `DashboardView.tsx`, `QuotaCards` 相关 | 有窗口置顶；天/时/分倒计时 |
| Cursor 双窗口 | 配额解析逻辑 | **Included + On-Demand** 两窗口同屏 |
| Antigravity / Grok JSON | daemon 配额刷新 | `agy usage --json`、`grok usage --json` |
| Claude/Codex 自定义源提示 | `DashboardView.tsx` | 无本地 token 时明确提示，不伪造数字 |
| 离线重连 | `App.tsx`, `DashboardView.tsx` | 状态栏点击重连 + 仪表盘重连条 |

## 5. 代理与设置

| 功能点 | 关键文件 | 不可破坏约束 |
| --- | --- | --- |
| 只读扫描 Skills / Rules / MCP | `agent-config.ts`, `AgentsView.tsx` | **脱敏**密钥与 token，不向外发送 |
| 一键安装 MCP / Skill | `SetupView.tsx`, `message-host.ts`, `shub install-mcp` | 走 CLI 子进程，失败可感知 |
| 五平台实时配额开关 | `SetupView.tsx`, settings 契约 | 默认尊重用户开关；刷新不阻塞 UI |
| 重启后台守护进程 | `SetupView.tsx` | 仅重启 daemon，不删索引 |
| 单刷新按钮 | `App.tsx` / 各 Tab | 避免重复多个全局刷新入口造成竞态 |
| `init` 即刻推送本地设置 | `message-host.ts` | Webview `init` 后立刻收到 settings + daemon 状态 |

## 6. CLI / MCP / 发布

| 功能点 | 关键文件 | 不可破坏约束 |
| --- | --- | --- |
| 7 个 MCP 只读工具 + 可选管理/导出 | `packages/mcp-server/`, `packages/core/src/contracts/mcp.ts` | 原 7 工具保持兼容；`export_session_markdown` 只读；`rename_session` / `pin_session` / `hide_session` 默认关闭（`SESSION_HUB_ENABLE_WRITE_TOOLS` / `--enable-write-tools`），**仅改 SQLite 元数据**；`get_context` 必须带 `untrusted` 包裹 |
| MCP Resources / Prompts | `packages/mcp-server/src/server.ts` | `session://recent`、`session://{id}/changes`；prompts `resume-last-task`、`weekly-summary` |
| session-handoff skill | `skills/session-handoff/`, `packages/cli/assets/skills/` | `shub install-skill` 安装包内全部 skills |
| 软链安全 `realpathSync` | `packages/mcp-server` 入口 | npm 全局软链下可解析真实路径 |
| `shub install-mcp --help` | `packages/cli/src/cli.ts` | `--help` **exit 0** 且不写配置 |
| monorepo / npm 自动解析 | `cli.ts`, 打包脚本 | 开发树与全局安装均可找到 `session-hub-mcp` |
| 包内 `assets/skills/session-hub/SKILL.md` | `packages/cli/assets/` | 发布物含 Skill，版本与包一致 |
| 动态 `package.json` 版本 | `core`/`cli`/`mcp-server` health & about | 禁止写死旧版本号 |
| CI & Release | `.github/workflows/ci.yml`, release 工作流 | npm `@session-hub/*` + Open VSX + GitHub Release VSIX |
| 双语文档 | `README.md`, `README.zh-CN.md` | 英文/中文分离；导航链接同步 |
| Webview i18n | `webview-ui/src/lib/i18n.ts` | 用户可见串走 `t()`，中英键成对 |

---

**维护约定**：新增用户可见行为时，在本文件补一行「功能 + 文件 + 约束」；删除功能前先在此划掉并写迁移说明。