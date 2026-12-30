import { defineConfig } from "vitepress";

export default defineConfig({
  base: "/session-hub/",
  title: "Session Hub",
  description:
    "Local, offline, cross-CLI AI coding session hub — MCP, CLI (shub), and VS Code extension.",
  ignoreDeadLinks: false,
  lastUpdated: true,
  locales: {
    root: {
      label: "English",
      lang: "en",
      themeConfig: {
        nav: [
          { text: "Guide", link: "/guide", activeMatch: "^/guide" },
          { text: "Install", link: "/install", activeMatch: "^/install" },
          { text: "Architecture", link: "/architecture", activeMatch: "^/architecture" },
          { text: "Features", link: "/FEATURES", activeMatch: "^/FEATURES" },
        ],
        sidebar: [
          {
            text: "Getting started",
            items: [
              { text: "Quick guide (MCP & Skills)", link: "/guide" },
              { text: "Installation & deployment", link: "/install" },
            ],
          },
          {
            text: "Reference",
            items: [
              { text: "Architecture & security", link: "/architecture" },
              { text: "Feature baseline", link: "/FEATURES" },
            ],
          },
        ],
        socialLinks: [
          {
            icon: "github",
            link: "https://github.com/fandesfyf/session-hub",
          },
        ],
        search: { provider: "local" },
        outline: [2, 3],
        footer: {
          message: "Released under the Apache-2.0 License.",
          copyright: "Session Hub — Local-first AI Coding Session Hub",
        },
        editLink: {
          pattern:
            "https://github.com/fandesfyf/session-hub/edit/main/docs/:path",
        },
      },
    },
    zh: {
      label: "简体中文",
      lang: "zh-CN",
      link: "/zh/",
      themeConfig: {
        nav: [
          { text: "指南", link: "/zh/guide", activeMatch: "^/zh/guide" },
          { text: "安装", link: "/zh/install", activeMatch: "^/zh/install" },
          { text: "架构", link: "/zh/architecture", activeMatch: "^/zh/architecture" },
          { text: "功能清单", link: "/zh/FEATURES", activeMatch: "^/zh/FEATURES" },
        ],
        sidebar: [
          {
            text: "入门",
            items: [
              { text: "快速使用（MCP 与 Skills）", link: "/zh/guide" },
              { text: "安装与部署", link: "/zh/install" },
            ],
          },
          {
            text: "参考文档",
            items: [
              { text: "架构与安全边界", link: "/zh/architecture" },
              { text: "功能清单与基线", link: "/zh/FEATURES" },
            ],
          },
        ],
        socialLinks: [
          {
            icon: "github",
            link: "https://github.com/fandesfyf/session-hub",
          },
        ],
        search: { provider: "local" },
        outline: [2, 3],
        footer: {
          message: "基于 Apache-2.0 许可证开源",
          copyright: "Session Hub — 纯本地跨 CLI AI 会话中心",
        },
        editLink: {
          pattern:
            "https://github.com/fandesfyf/session-hub/edit/main/docs/:path",
        },
      },
    },
  },
  head: [["link", { rel: "icon", href: "/session-hub/icon.png" }]],
  themeConfig: {
    logo: "/icon.png",
  },
});
