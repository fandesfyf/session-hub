/**
 * Lightweight webview UI strings (zh-CN default, en when VS Code language is not Chinese).
 */

let locale: "zh-CN" | "en" = "zh-CN";

const dict: Record<"zh-CN" | "en", Record<string, string>> = {
  "zh-CN": {
    "nav.sessions.short": "列表",
    "nav.dashboard.short": "用量",
    "nav.agents.short": "配置",
    "nav.setup.short": "设置",
    "nav.sessions.panel": "会话",
    "nav.dashboard.panel": "仪表板",
    "nav.agents.panel": "代理",
    "nav.setup.panel": "设置",
    "nav.sessions.tip": "会话列表",
    "nav.dashboard.tip": "用量仪表板",
    "nav.agents.tip": "各代理的 Skill、规则与 MCP",
    "nav.setup.tip": "Session Hub MCP/Skill 安装",
    "nav.refresh": "刷新",
    "nav.views": "视图",
    "sessions.loaded": "已加载",
    "sessions.of": "/",
    "sessions.unit": "个会话",
    "sessions.loadAll": "加载全部",
    "sessions.refreshing": "刷新中…",
    "sessions.searchPlaceholder": "搜索消息、工具或代码…",
    "sessions.empty": "暂无会话。请确认 daemon 已连接并点击刷新。",
    "sessions.loading": "正在加载会话…",
    "sessions.noMatch": "无匹配会话，请调整筛选条件。",
    "sort.menu": "排序与显示",
    "sort.section": "排序",
    "sort.display": "显示",
    "sort.compact": "紧凑行",
    "sort.openInEditor": "在编辑器中打开聊天",
    "sort.date-desc": "日期（最新）",
    "sort.date-asc": "日期（最旧）",
    "sort.messages-desc": "消息（从高到低）",
    "sort.messages-asc": "消息（从低到高）",
    "sort.changes-desc": "更改（从高到低）",
    "sort.changes-asc": "更改（从低到高）",
    "sort.size-desc": "文件大小（从大到小）",
    "sort.size-asc": "文件大小（从小到大）",
    "detail.back": "← 返回",
    "detail.export": "⧉ 导出",
    "detail.resume": "▷ 继续",
    "detail.copyResume": "⎘ 复制",
    "detail.exportTip": "导出为 Markdown",
    "detail.resumeTip": "在终端继续此会话",
    "detail.copyResumeTip": "复制 Resume 命令 / 会话 ID",
    "detail.refresh": "刷新",
    "detail.openInPanel": "在主面板打开",
    "dashboard.7d": "7 天",
    "dashboard.30d": "30 天",
    "dashboard.all": "全部",
    "dashboard.refresh": "刷新",
    "dashboard.openPanel": "在主面板打开",
    "dashboard.waiting": "等待宿主推送 usage/dashboard…",
    "dashboard.sessions": "会话数",
    "dashboard.tokens": "总 Token",
    "dashboard.cost": "估算费用",
    "dashboard.cacheHit": "缓存命中",
    "dashboard.trend": "活跃趋势",
    "dashboard.refreshQuota": "刷新配额",
    "setup.quotaTitle": "实时配额拉取",
    "setup.quotaEnable": "启用实时配额拉取",
    "setup.installAll": "全部一键安装",
    "setup.installing": "安装中…",
    "setup.refreshStatus": "刷新状态",
    "setup.refreshing": "刷新中…",
  },
  en: {
    "nav.sessions.short": "Sessions",
    "nav.dashboard.short": "Usage",
    "nav.agents.short": "Agents",
    "nav.setup.short": "Setup",
    "nav.sessions.panel": "Sessions",
    "nav.dashboard.panel": "Dashboard",
    "nav.agents.panel": "Agents",
    "nav.setup.panel": "Settings",
    "nav.sessions.tip": "Session list",
    "nav.dashboard.tip": "Usage dashboard",
    "nav.agents.tip": "Skills, rules & MCP per agent",
    "nav.setup.tip": "Install Session Hub MCP & Skill",
    "nav.refresh": "Refresh",
    "nav.views": "Views",
    "sessions.loaded": "Loaded",
    "sessions.of": "of",
    "sessions.unit": "sessions",
    "sessions.loadAll": "Load all",
    "sessions.refreshing": "Refreshing…",
    "sessions.searchPlaceholder": "Search messages, tools, or code…",
    "sessions.empty": "No sessions. Ensure the daemon is connected and refresh.",
    "sessions.loading": "Loading sessions…",
    "sessions.noMatch": "No matching sessions. Adjust filters.",
    "sort.menu": "Sort & display",
    "sort.section": "Sort",
    "sort.display": "Display",
    "sort.compact": "Compact rows",
    "sort.openInEditor": "Open chat in editor",
    "sort.date-desc": "Date (newest)",
    "sort.date-asc": "Date (oldest)",
    "sort.messages-desc": "Messages (high → low)",
    "sort.messages-asc": "Messages (low → high)",
    "sort.changes-desc": "Files changed (high → low)",
    "sort.changes-asc": "Files changed (low → high)",
    "sort.size-desc": "File size (large → small)",
    "sort.size-asc": "File size (small → large)",
    "detail.back": "← Back",
    "detail.export": "⧉ Export",
    "detail.resume": "▷ Resume",
    "detail.copyResume": "⎘ Copy",
    "detail.exportTip": "Export as Markdown",
    "detail.resumeTip": "Resume this session in the terminal",
    "detail.copyResumeTip": "Copy resume command / session ID",
    "detail.refresh": "Refresh",
    "detail.openInPanel": "Open in main panel",
    "dashboard.7d": "7 days",
    "dashboard.30d": "30 days",
    "dashboard.all": "All",
    "dashboard.refresh": "Refresh",
    "dashboard.openPanel": "Open in main panel",
    "dashboard.waiting": "Waiting for usage/dashboard from host…",
    "dashboard.sessions": "Sessions",
    "dashboard.tokens": "Total tokens",
    "dashboard.cost": "Est. cost",
    "dashboard.cacheHit": "Cache hit",
    "dashboard.trend": "Activity trend",
    "dashboard.refreshQuota": "Refresh quotas",
    "setup.quotaTitle": "Live quota fetch",
    "setup.quotaEnable": "Enable live quota fetch",
    "setup.installAll": "Install all",
    "setup.installing": "Installing…",
    "setup.refreshStatus": "Refresh status",
    "setup.refreshing": "Refreshing…",
  },
};

export function setUiLocale(lang: string | undefined): void {
  const normalized = (lang ?? "zh-CN").toLowerCase();
  locale = normalized.startsWith("zh") ? "zh-CN" : "en";
}

export function uiLocale(): "zh-CN" | "en" {
  return locale;
}

export function t(key: string, vars?: Record<string, string | number>): string {
  const table = dict[locale];
  let text = table[key] ?? dict.en[key] ?? dict["zh-CN"][key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function sortOptionLabel(sortKey: string): string {
  return t(`sort.${sortKey}`);
}