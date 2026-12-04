# Vantage

A card-based dark layout for Herdr App with the **Aura Soft Dark** theme, a rounded top bar with labeled panel buttons (`Files`, `Changes`, optional `Browser`), **Spaces** that list every conversation, and **Agents** with real task titles and Claude Code-style GitHub PR badges.

![Vantage](preview.png)

## What you see

- **Left sidebar (`284px`, resizable `44px–480px`)**: four rounded cards (`radius: 14`, `1px` border) with `12px` gaps:
  1. Brand header (`workspace-chrome`, `38px`).
  2. **Spaces** (`vantage-spaces`): one entry per space, never merged by repo (repeated names get a dim `#1`, `#2`). Each has a header (colored avatar, name, git branch/ahead-behind pill, tab count, `+` new-tab button, fold chevron; folded it shows the space's status and rolled-up PR badge) and indented rows under a `1.5px` left border (accent on the shown tab): one per tab, or one per agent pane when a tab is split between several conversations. A row is `38px` with: status at the left in a `12px` column (spinner `working`, `8px` dot `blocked`, `7px` dot `done` = finished while unseen), the program icon, the task title (`12.5px`), and under it `Opus 5.5 · 75%` (`10.5px` dim; the context-left percent is `ansi2` above 50, `ansi3` above 20, else `ansi1`), then split count `◫ N`, a `Needs you` chip when blocked, and the PR badge. Rows without model data are `27px` and single-line.
  3. **Agents** (`vantage-agents`): Pinned / Priority or Grouped-by-space rows showing a colored space dot, agent icon, full-width task title (manual tab name → Claude Code / Antigravity title → live title → space fallback), split indicator, GitHub PR badge (green `#3fb950` when any PR is open, purple `#a371f7` when all are merged, red `#f85149` CI dot when failing), elapsed time (or pin button on hover), and live status mark.
  4. Footer (`workspace-chrome`, `72px`).
- **Right workspace**:
  - **Top bar** (`vantage-tabs`, `38px` rounded card): pill tabs on the left with program icon + real task title (a split tab shows its focused conversation and a `+N` badge; its tooltip lists them all) + status mark + close `×`; `+`, `Files`, `Changes` (and `Browser`, `To-do`, `Timeline` when the layout has `browser`, `todo`, `timeline` blocks) on the right.
  - **Main terminal panes** (`vantage-pane` header: the pane's conversation title, else the program name; `radius: 14`, `#a277ff` focus border) beside the collapsible right side panel (`files`, `changes`, optional `browser`).
  - **Bottom status bar** (`workspace-status`, `32px` rounded card).
  - **Toasts** (`vantage-toast`, root `"toast"`): for an agent, a `3px` color bar (`blocked` / `done`), the program icon, the conversation title with a `Needs you` / `Done` chip, and a second line with the space and the agent's question or the start of its last reply (read with `hc read <addr> --lines 80`). Other notifications look like Herdr's stock toast.

## How it behaves

- Clicking a PR badge on any agent row opens a scrollable popup listing PRs for that agent sorted `OPEN` → `MERGED` → `CLOSED` (with an **Open / All** filter defaulting to Open when open PRs exist), repo, number, title, state badge, CI status badge (`CI passed` / `CI running` / `CI failed`), click-to-open in the default browser (`cx.open_url`), and a per-row **Copy** button (`cx.write_to_clipboard`).
- Clicking a row in **Spaces** selects that space and tab (and focuses that pane for a split conversation); `+` on a space header runs `tab.new` in that space.
- `vantage-tabs.browser`, `vantage-tabs.todo` and `vantage-tabs.timeline` (bind them in `keys.json`) show that panel, or hide it when it's already shown.
- `vantage-agents` syncs titles and PR status off the UI thread on startup, every 45 seconds while focused, 2.5 seconds after any agent finishes a turn, and when clicking the refresh icon. Results are cached in `localStorage` and shared to `vantage-spaces` and `vantage-tabs` via `shared("vantage.agentsMeta")`.

## Built from

- Theme: `themes/aura-soft-dark.json`
- Layout: `layouts/vantage.json`, `layouts/vantage.svg`
- Mods:
  - `mods/vantage-agents/` (`main.js`, `mod.json`, `sync-agents-meta.py`, `icons/*.svg`)
  - `mods/vantage-spaces/` (`main.js`, `mod.json`)
  - `mods/vantage-tabs/` (`main.js`, `mod.json`)
  - `mods/vantage-pane/` (`main.js`, `mod.json`, `*.svg`; a clone of Herdr's `pane`)
  - `mods/vantage-toast/` (`main.js`, `mod.json`, `words.js` from munza/herdr-mods better-alerts, Apache-2.0)
- Shipped Herdr mods used: `workspace-chrome`, `workspace-status`, `files`, `changes`, `menu`, `new-menu`.
- Optional integration: if you have the community `browser` mod installed, add `{ "id": "browser", "type": "block", "content": { "mod": "browser" } }` to `panel-body` and merge `keys.json` (`cmd-shift-b` → `vantage-tabs.browser`); `vantage-tabs` automatically shows the `Browser` button.
- External programs run:
  - `python3` (`mods/vantage-agents/sync-agents-meta.py`)
  - `hc` (`ls --json`, `get <addr> --json`, `read --lines 600 <addr>`, `read <addr> --lines 80` for toasts, `machine ls --json`)
  - `lsof` (maps running Antigravity PIDs to `~/.gemini/antigravity-cli/presence/*.lock`)
  - Read-only SQLite access to `~/.gemini/antigravity-cli/conversation_summaries.db` and read-only scans of `~/.claude/sessions/<pid>.json`, `~/.claude/projects/*/*.jsonl` and `~/.gemini/antigravity-cli/brain/*/transcript.jsonl`
  - Read-only `git` (`status --porcelain=v2 --branch`, `rev-parse`, `remote get-url`)
  - `gh` (`api graphql`, `pr list`)

## Done when

1. `herdr-app check` passes on `vantage-agents`, `vantage-spaces`, `vantage-tabs`, `vantage-pane`, and `vantage-toast`.
2. `herdr-app do layout.switch '{"name":"vantage"}'` switches with `"errors": []`.
3. `Agents` displays real titles and color-coded PR badges; clicking a badge opens the PR popover.
4. `Spaces` shows two spaces in the same repo as two entries, lists each tab (and each conversation of a split tab) with its status, title and `model · context%`.
5. `vantage-tabs` renders rounded tab pills with real titles and labeled `Files` / `Changes` buttons.
