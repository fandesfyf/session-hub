import { defineConfig } from "vitepress";

export default defineConfig({
  base: "/session-hub/",
  title: "Session Hub",
  description:
    "Local, offline, cross-CLI AI coding session hub — MCP, CLI (shub), and VS Code extension.",
  ignoreDeadLinks: true,
  rewrites: {
    "zh/install.md": "install.md",
    "zh/architecture.md": "architecture.md",
    "zh/FEATURES.md": "FEATURES.md",
  },
  locales: {
    root: {
      label: "English",
      lang: "en",
      themeConfig: {
        nav: [
          { text: "Guide", link: "/guide" },
          { text: "Install", link: "/zh/install", activeMatch: "/zh/install" },
          {
            text: "Architecture",
            link: "/zh/architecture",
            activeMatch: "/zh/architecture",
          },
          {
            text: "Features",
            link: "/zh/FEATURES",
            activeMatch: "/zh/FEATURES",
          },
        ],
        sidebar: [
          {
            text: "Getting started",
            items: [{ text: "Quick guide", link: "/guide" }],
          },
          {
            text: "Reference (简体中文)",
            items: [
              { text: "Installation & deployment", link: "/zh/install" },
              { text: "Architecture & security", link: "/zh/architecture" },
              { text: "Feature baseline", link: "/zh/FEATURES" },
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
          { text: "指南", link: "/zh/guide" },
          { text: "安装", link: "/zh/install" },
          { text: "架构", link: "/zh/architecture" },
          { text: "功能清单", link: "/zh/FEATURES" },
        ],
        sidebar: [
          {
            text: "入门",
            items: [{ text: "快速使用", link: "/zh/guide" }],
          },
          {
            text: "文档",
            items: [
              { text: "安装与部署", link: "/zh/install" },
              { text: "架构与安全", link: "/zh/architecture" },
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