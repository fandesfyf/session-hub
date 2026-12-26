# Change Log

## [0.1.2] - 2026-12-26

- Redesigned geometric converging-hub extension icon (`icon.png` + monochrome Activity Bar `icon.svg`).
- Custom searchable project dropdown, single-row left-aligned project group headers with copy-path button, and Antigravity workspace inference.
- Fixed Markdown headings/nested lists, folded consecutive thinking/tool steps into one summary row, added real turn timestamps and header tooltips, and aligned typography with CCAssist.
- Clickable offline status bar reconnect, Dashboard offline reconnect bar, and collapsible Top-8 model chart.
- First Open VSX release.

## [0.1.1] - 2026-12-25

- Antigravity reply restoration (`PLANNER_RESPONSE.content`), deduplication, folded thinking, and `agy --resume`.
- Standalone detached daemon with auto-reconnect and multi-window `data_revision` sync.
- Fixed stale session detail on quick switching, pinned detail header, model names in header, single-file `fs.watch` fast path, and instant Settings load.
- Added **Restart background daemon** button in Settings and removed duplicate refresh icons.

## [0.1.0] - 2026-12-25

First marketplace release. See the [repository CHANGELOG](https://github.com/fandesfyf/session-hub/blob/main/CHANGELOG.md#010---2026-12-25).

- Offline Webview UI: Sessions, Dashboard (30d default), Agents, Settings.
- Requires local `shub` CLI / `shub serve` daemon (installed via repo or `npm i -g @session-hub/cli`).
- Live quota fetch toggles and bilingual manifest strings (`package.nls*.json`).