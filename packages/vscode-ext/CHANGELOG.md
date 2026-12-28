# Change Log

## [0.1.4] - 2026-12-28

- Cross-platform slug decoding (hidden dot-dirs, macOS `/Users`, Windows drive letters), Windows `cd /d` resume quoting, safe archive filenames, and 3-OS CI matrix.
- Sessions list `groupBy` selector (`project` / `none` / `provider` / `model`), `docs/FEATURES.md` regression baseline, instant anchor pre-seeding for Resume/Copy while loading, and CCAssist-style detail usage/changes footer.

## [0.1.3] - 2026-12-28

- Live quota fetching for all 5 providers (#11, #12) with Cursor Included/On-Demand dual windows, single-column quota list, and day/hour/minute countdowns.
- Async quota subprocesses, `/quota/refresh` deduplication, and no reconnect thrashing on timeouts.
- Sidebar live FTS message search as you type, preserved Sessions tab state, deferred search clearing, and pinned list/detail controls.
- Fixed npm `session-hub-mcp` symlink entry, `install-mcp --help`, bundled `SKILL.md`, dynamic versions, Antigravity `[thinking]` delimiters and workspace filtering, and i18n polish.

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