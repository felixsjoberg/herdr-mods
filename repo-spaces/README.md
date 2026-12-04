# Repo Spaces (`vantage-spaces`)

![Repo Spaces](preview.png)

Standalone **Spaces** sidebar mod for Herdr App. Every space is its own entry (spaces in the same repo stay separate, numbered `#1`, `#2` when their names repeat). Under each space header (avatar, name, git branch pill, tab count, `+` new tab, fold chevron) it lists the space's tabs, and a tab split into several agent panes lists one row per conversation. Each row shows the agent's status on the left (spinner while working, a dot when it finished unseen or needs you), the program icon and the real task title; with `vantage-agents` also the model and context left (`Opus 5.5 · 75%`) and PR badges.

## Install

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/felixsjoberg/herdr-mods/tree/main/repo-spaces
```

## What it runs

Runs read-only `git` (`status --porcelain=v2 --branch`, `rev-parse`) and `hc machine ls --json`. Reads `shared("vantage.agentsMeta")` when `vantage-agents` is installed.

## Integration

Point your layout's `spaces` block to `"mod": "vantage-spaces"`.
