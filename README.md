# Herdr Mods

Layouts and mods for [Herdr App](https://herdr.dev) built for running many parallel coding agents (**Claude Code**, **Antigravity**, **Codex**) with live GitHub PR visibility, per-conversation status, model and context.

Pick the full **Vantage** layout, or drop individual mods into your own layout — ask your coding agent to add any folder below.

---

### [Vantage](vantage/) *(Layout)*

[<img src="vantage/preview.png" width="760" alt="Vantage layout">](vantage/)

A dark, card-based workspace layout (**Aura Soft Dark** theme included) combining a glass pill top bar with labeled panel toggles, **Spaces** that list every conversation, and Claude Code-style GitHub **PR status badges** directly on every **Agent** row.

- **Glass pill top bar (`vantage-tabs`):** rounded top bar with icon + real task title tabs, `+`, and labeled `Files` / `Changes` (plus optional `Browser`) buttons.
- **Spaces (`vantage-spaces`):** one entry per space with its tabs (and each conversation of a split tab) underneath: status at the left, task title, model and context left (`Opus 5.5 · 75%`), branch pill, PR badges, and a `+` button for a new tab in that space.
- **Pane headers (`vantage-pane`):** each pane is named by its own conversation, so both sides of a split are clear.
- **Toasts (`vantage-toast`):** Herdr's bottom-right alert names the conversation, says Needs you / Done, and shows the agent's question or how its reply began.
- **Agents with PR badges (`vantage-agents`):** real task titles (Claude Code session titles + Antigravity local conversation titles), green/purple PR count badges (green = open, purple = all merged, red dot = failing CI), and a clickable PR popover to jump straight to GitHub.
- **Theme included:** ships with `themes/aura-soft-dark.json` (light mode falls back to `paper`).

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/felixsjoberg/herdr-mods/tree/main/vantage
```

---

### [Agent PRs](agent-prs/) *(Mod)*

[<img src="agent-prs/preview.png" width="320" alt="Agent PRs sidebar mod">](agent-prs/)

Standalone **Agents** sidebar mod that replaces generic repo prefixes with real task titles and adds Claude Code-style GitHub PR status badges (`open` in green, `merged` in purple, CI failure indicator) with a clickable PR list popover.

Works with Claude Code (`~/.claude/projects/*/*.jsonl`), Antigravity (`agy` via `presence/*.lock` + `conversation_summaries.db`), and any git feature branch via a single batched `gh api graphql` query.

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/felixsjoberg/herdr-mods/tree/main/agent-prs
```

---

### [Repo Spaces](repo-spaces/) *(Mod)*

[<img src="repo-spaces/preview.png" width="320" alt="Repo Spaces sidebar mod">](repo-spaces/)

Standalone **Spaces** sidebar mod: one entry per space, its tabs and each split conversation listed underneath with status, task title, model and context left (with `vantage-agents`), PR badges, and a `+` button for a new tab.

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/felixsjoberg/herdr-mods/tree/main/repo-spaces
```

---

## Install by hand

To install the full **Vantage** layout (including `themes/aura-soft-dark.json`, all three mods, and automatic detection for optional `browser` / `smart-scroll` mods):

```sh
git clone https://github.com/felixsjoberg/herdr-mods.git
cd herdr-mods
./install.sh
herdr-app do layout.switch '{"name":"vantage"}'
```

Each folder also contains a `RECIPE.md` describing what it shows, what external commands it runs, and how to build or adapt it from scratch.

## Requirements

- Herdr App (`0.1.18+`)
- `python3` and authenticated GitHub CLI (`gh auth status`) for live PR status badges.

## License

MIT, see [`LICENSE`](LICENSE).
