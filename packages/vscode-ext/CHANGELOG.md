# Change Log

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