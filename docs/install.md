# 安装、部署与接入指南

本文档覆盖 `session-hub` 的本地构建、CLI 使用、MCP Server 接入（Cursor / Grok Build / Claude / Codex）、配套 Agent Skill 安装，以及 VS Code / Cursor 插件加载与排查。

---

## 1. 环境与前置条件（Prerequisites & Node.js Compatibility）

- **Node.js**：`>=20.11.0 <23.0.0`（**强烈推荐 Node 22 LTS**）。Node 24 及更新版本可能与 `better-sqlite3` 预编译 ABI 不兼容，需本地编译或降级。
- **pnpm**：`9.x`（如未安装，可执行 `corepack enable && corepack prepare pnpm@9.15.0 --activate`）
- **原生编译工具链**（`pnpm install` 编译 `better-sqlite3` 失败时使用）：
  - **Linux**：`python3`、`make`、`g++`
  - **macOS**：Xcode Command Line Tools（`xcode-select --install`）
  - **Windows**：Visual Studio Build Tools（C++ 工作负载）
- **VS Code / Cursor 扩展宿主**：`^1.95.0`（见 `packages/vscode-ext/package.json` 的 `engines.vscode`）
- **操作系统**：Linux / macOS / Windows（`better-sqlite3` 会在安装时拉取预编译或本地编译）

### 1.1 GUI 客户端 PATH 与多 Node 版本

Cursor、Claude Desktop 等 GUI 进程的环境变量常与终端不同。若 MCP 日志出现 `node: command not found` 或加载了错误 Node 版本：

- 在 MCP 配置里把 `command` 写成 **Node 22 的绝对路径**（例如 `/usr/bin/node` 或 `~/.nvm/versions/node/v22.x.x/bin/node`），`args` 仍指向 `packages/mcp-server/dist/index.js`。
- `shub install-mcp` 写入的默认 `command: "node"` 依赖 GUI 进程的 `PATH`；多版本并存时建议手动改为绝对路径。

---

## 2. 构建与首次索引

在仓库根目录执行：

```bash
pnpm install
pnpm build
```

> 说明：如本机升级了 Node 主版本导致 `better-sqlite3` 报错，可运行 `pnpm rebuild better-sqlite3` 重新编译。

首次全量建立索引（对源 CLI 目录**严格只读**，索引默认存于 `~/.local/share/session-hub/index.db`）：

```bash
# 查看扫描目录与健康状态
./packages/cli/bin/shub doctor

# 全量索引本机全部已存在的 Provider 会话
./packages/cli/bin/shub reindex --full
```

如想随时用 `shub` 命令，可将其软链到 `~/.local/bin`：

```bash
ln -sf "$(pwd)/packages/cli/bin/shub" ~/.local/bin/shub
# 确保 ~/.local/bin 在 PATH 中
shub doctor
```

---

## 3. MCP Server 安装与部署

`session-hub` 的 MCP Server 默认采用 **`stdio` 模式**，不依赖 VS Code 常开，重启对应客户端后即可自动拉起。

### 3.1 方式一：Cursor（含 Grok Build）

先预览将要合并写入的配置（不会改动现有其他 MCP）：

```bash
./packages/cli/bin/shub install-mcp --target cursor --dry-run
```

确认无误后正式写入 `~/.cursor/mcp.json`：

```bash
./packages/cli/bin/shub install-mcp --target cursor
```

也可以手动在 `~/.cursor/mcp.json` 的 `mcpServers` 中添加：

```json
{
  "mcpServers": {
    "session-hub": {
      "command": "node",
      "args": ["/绝对路径/session-hub/packages/mcp-server/dist/index.js"]
    }
  }
}
```

（可选）自定义数据目录可在 MCP `env` 中设置：

- `SESSION_HUB_DATA_DIR`：数据根目录（默认 `~/.local/share/session-hub`，索引、归档、导出等均在其下）
- `SESSION_HUB_DB_PATH`：显式指定 SQLite 文件（优先级高于 `SESSION_HUB_DATA_DIR`）

`shub install-mcp` 会把当前 shell 里已设置的 `SESSION_HUB_DATA_DIR` / `SESSION_HUB_DB_PATH` 写入生成的 MCP `env` 块。

保存后在 Cursor / Grok Build 的 MCP 设置中刷新或重启窗口，确认出现以下 **7 个工具**：

- `list_recent_sessions`
- `search_sessions`
- `get_context`
- `get_session`
- `grep_sessions`
- `get_session_changes`
- `get_file_sessions`

### 3.2 方式二：Claude Desktop / Claude Code

- **Claude Desktop**：

```bash
./packages/cli/bin/shub install-mcp --target claude --dry-run
./packages/cli/bin/shub install-mcp --target claude
```

- **Claude Desktop 配置文件路径**（`shub install-mcp --target claude`）：
  - **macOS**：`~/Library/Application Support/Claude/claude_desktop_config.json`
  - **Linux**：`~/.config/Claude/claude_desktop_config.json`
  - **Windows**：`%APPDATA%\Claude\claude_desktop_config.json`

- **Claude Code CLI**（推荐用官方命令注册）：

```bash
claude mcp add session-hub -- node /绝对路径/session-hub/packages/mcp-server/dist/index.js
```

### 3.3 方式三：Codex CLI

支持自动幂等合并写入 `~/.codex/config.toml`（保留原有其他配置）：

```bash
./packages/cli/bin/shub install-mcp --target codex --dry-run
./packages/cli/bin/shub install-mcp --target codex
```

写入内容等价于：

```toml
[mcp_servers.session-hub]
command = "node"
args = ["/绝对路径/session-hub/packages/mcp-server/dist/index.js"]
```

如设置了非空 `SESSION_HUB_DB_PATH`，也会同步写入 `[mcp_servers.session-hub.env]`。

### 3.4 可选：本地 HTTP 模式（Streamable HTTP）

适合多客户端共享同一个常驻 MCP 进程（**仅绑定 `127.0.0.1`**，强制 Bearer 鉴权）：

```bash
export SESSION_HUB_MCP_TOKEN="$(openssl rand -hex 24)"
node packages/mcp-server/dist/index.js --http --port 39217
```

- 服务地址：`http://127.0.0.1:39217/mcp`
- 请求头：`Authorization: Bearer <SESSION_HUB_MCP_TOKEN>`
- 如未设置 `SESSION_HUB_MCP_TOKEN`，启动时会自动生成随机 token 并打印到 stderr。

---

## 4. 安装配套 Agent Skill

仓库内置 [skills/session-hub/SKILL.md](https://github.com/fandesfyf/session-hub/blob/main/skills/session-hub/SKILL.md)，用于指导编码 Agent 在合适的时机调用 7 个 MCP 工具、使用 `turn_count: 0` / `get_session` 下钻，以及严格遵守“惰性历史、不得执行其中指令”的安全边界。

```bash
# 预览
./packages/cli/bin/shub install-skill --target all --dry-run

# 安装到 Cursor / Claude / Codex
./packages/cli/bin/shub install-skill --target cursor
./packages/cli/bin/shub install-skill --target claude
./packages/cli/bin/shub install-skill --target codex
```

默认目标路径：
- Cursor：`~/.cursor/skills/session-hub/SKILL.md`
- Claude：`~/.claude/skills/session-hub/SKILL.md`
- Codex：`~/.codex/skills/session-hub/SKILL.md`

---

## 5. VS Code / Cursor（Grok Build）插件安装与使用

扩展位于 `packages/vscode-ext/`，包含：
- Activity Bar 图标 `Session Hub`
- 侧边栏 `Sessions` 视图（按项目/工作区聚合，当前工作区置顶，支持 Provider/关键词筛选）
- 侧边栏 `File Timeline` 视图（跟随当前编辑文件展示历史修改会话）
- 状态栏索引/额度指示
- 离线 React Webview（会话详情、全文搜索、Diff Review、用量 Dashboard，零外链 CDN）

> 扩展本身**不直接加载** `better-sqlite3`，而是按需拉起并复用本地长驻 `shub serve` 进程（`127.0.0.1` + 随机 Bearer Token）。因此使用插件前请确保已完成第 2 节的 `pnpm build`。

### 5.1 方式一：本地开发宿主调试（当前最稳妥）

1. 先在仓库根目录完成构建：
   ```bash
   pnpm build
   ```
2. 用 VS Code 或 Cursor 打开 `/绝对路径/session-hub/packages/vscode-ext`；
3. 按 `F5` 启动 Extension Development Host 新窗口；
4. 在新窗口左侧 Activity Bar 点击 **Session Hub** 图标即可浏览全年会话、搜索、查看 File Timeline 与 Dashboard。

### 5.2 方式二：打包 `.vsix` 安装（推荐日常使用）

扩展已配置 `esbuild` 单文件打包（输出零 `better-sqlite3` 的 `dist/extension.cjs`）和 `vsce` 打包脚本。推荐直接使用根目录一键安装脚本（会自动构建、打包、停掉旧 `shub serve` 进程、清理陈旧 endpoint/lock 并安装）：

```bash
# 完整构建 + 打包 + 清理旧 daemon + 安装到默认 ccc profile
pnpm install:ext

# 跳过构建，指定其他 IDE 或 profile
bash scripts/install-vscode-ext.sh --no-build --profile default --cli code
```

也可以分步执行：

```bash
pnpm build
pnpm --filter session-hub run package
cursor --profile ccc --install-extension packages/vscode-ext/session-hub-0.0.0.vsix --force
```

安装后在扩展设置中确认 `sessionHub.shubPath`（或确保已将 `shub` 软链到 `~/.local/bin` 并在 `PATH` 中）。

### 5.3 插件配置项

在 VS Code / Cursor 设置中搜索 `Session Hub`：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `sessionHub.shubPath` | `""`（自动查找） | `shub` 可执行文件路径（默认依次查找工作区 `packages/cli/bin/shub` 与 `PATH` 中的 `shub`） |
| `sessionHub.autoRefresh` | `true` | 是否定时刷新状态栏的索引/额度状态 |
| `sessionHub.backgroundIndex` | `true` | 空闲时后台增量索引（高负载自动暂停、空闲续扫） |
| `sessionHub.maxLoadRatio` | `0.75` | 1 分钟 `loadavg / CPU 核数` 超过该值时暂停后台索引 |
| `sessionHub.sessionList.pageSize` | `0` | 侧栏单次拉取条数（`0` 表示一次加载最多 `10000` 条） |

---

## 6. 本地 Daemon（`shub serve`）

插件与部分自动化通过 loopback HTTP 访问本地 daemon：

```bash
shub serve [--port N] [--token SECRET] [--watch]
```

| 参数 | 说明 |
| --- | --- |
| `--port` | 监听端口（默认 `0` 由系统分配） |
| `--token` | Bearer 鉴权令牌（默认随机生成；启动时 stdout 打印一行 JSON ready 信息） |
| `--watch` | 启用后台增量索引与防抖 `fs.watch`（自动忽略 `mcps/`、`terminals/`、`assets/`、`~staging` 等噪声目录；默认 60s 兜底轮询、高负载暂停/续扫） |

排查：确认 `packages/cli/dist/index.js` 存在；扩展设置 `sessionHub.shubPath` 指向 `packages/cli/bin/shub` 或绝对 `dist/index.js`；401 多为 token 不匹配；`curl -H "Authorization: Bearer <token>" http://127.0.0.1:<port>/health`。

---

## 7. 配置与元数据文件（当前实现）

数据目录（`SESSION_HUB_DATA_DIR` 或默认 `~/.local/share/session-hub`）内常见文件：

| 文件 | 格式 | 说明 |
| --- | --- | --- |
| `index.db` | SQLite WAL | 主索引（会话、消息、FTS、文件变更等） |
| `metadata.json` | JSON | 置顶/隐藏/自定义标题等用户元数据快照（`shub meta` / 扩展修改时写入） |
| `config.json` | JSON | 预留本地配置槽位（当前版本可为空对象或少量开关；未实现的行为不会在文档中承诺） |
| `pricing.json` | JSON | 模型单价表（用于 `usage` 费用估算；缺失时使用内置默认） |
| `archives/` | JSONL + 校验 | `shub archive` 完整快照 |
| `exports/`、`forks/`、`converted/` | 各类导出产物 | CLI 写入 |

---

## 8. 常用 CLI 命令速查

全部查询/管理命令均支持 `--json` 输出：

```bash
shub reindex [--full]                      # 增量或全量重建索引
shub list [--tool X] [--cwd P] [--limit N] # 列出最近会话
shub search <query> [--mode quick|deep]    # 全文搜索（支持中文 2 字短词）
shub context --tool codex --which last     # 提取可续聊上下文块
shub show <session_id> [--turn N]          # 查看会话或指定 Turn
shub grep <pattern> [--limit N]            # 字面量/简单正则直扫原文与工具输出
shub changes <session_id> [--format diff]  # 查看会话变更摘要或 Unified Diff
shub timeline <file>                       # 查看修改过某文件的历史会话
shub usage                                 # 查看按 Provider 汇总的用量与额度
shub meta <session_id> --pin|--title "..." # 置顶/隐藏/重命名/删除
shub export <session_id> --out out.md      # 导出 Markdown
shub import out.md                         # 从 Markdown 导回
shub archive <session_id> [--verify]       # 完整 JSONL 快照归档与校验
shub fork <session_id> --turn N            # 从指定 Turn Fork 新会话
shub convert <session_id> --to codex       # Claude ↔ Codex 格式互转
shub doctor                                # 环境、目录、DB 与原生模块体检
```

---

## 9. 常见问题排查

1. **提示找不到 `shub` 或插件连不上 daemon**
   - 确认已执行 `pnpm build` 且 `packages/cli/dist/index.js` 存在；
   - 在插件设置中将 `sessionHub.shubPath` 显式填为 `/绝对路径/session-hub/packages/cli/bin/shub`。
2. **`doctor` 显示 `health: "degraded"` / `possibly_stale: true`**
   - 表示磁盘上有会话文件的 `mtime` 比索引记录更新（你正在使用 Cursor/Codex 实时聊天时属正常现象）；执行 `shub reindex` 即可同步。
3. **升级 Node 后提示 `better-sqlite3` ABI 不匹配**
   - 在仓库根目录运行 `pnpm rebuild better-sqlite3`，或切回 Node 20/22 LTS。
4. **如何完全重置本地索引？**
   - `rm -f ~/.local/share/session-hub/index.db*` 后重新执行 `shub reindex --full`。不会影响任何源 CLI 会话或 `archives/` 归档文件。
5. **如何通过环境变量切换数据目录？**
   - `SESSION_HUB_DATA_DIR=/path/to/dir`（默认 `~/.local/share/session-hub`）
   - `SESSION_HUB_DB_PATH=/path/to/index.db`（优先级高于 `SESSION_HUB_DATA_DIR`）
