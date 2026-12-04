// Vantage Spaces: Spaces sidebar, one entry per space (spaces in the same repo stay separate).
// A space with several tabs shows a header (avatar, name, git pill, tab count, "+" new tab, fold)
// with its tabs listed underneath by real task title, split count, and PR badge.
// A space with one tab renders as a single card row with its task title.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import {
  spaces,
  machines,
  panes,
  agents,
  run,
  openOverlay,
  exec,
  hc,
  theme,
  shared,
  setShared,
  watchFolder,
  window,
  layout,
  home,
  props,
  checking,
} from "herdr";

const PR_OPEN_COLOR = "#3fb950";
const PR_MERGED_COLOR = "#a371f7";
const CI_FAIL_COLOR = "#f85149";

function newSpaceArgs(m) {
  return m ? { machine: m } : { machine: "", folder: home() };
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 100;

function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}

const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
const FALLBACK = 60000;
const MARK = {
  ansi6: "#22a99a",
  ansi3: "#e3814f",
  ansi4: "#5b8def",
  ansi5: "#8b7cf6",
  ansi2: "#3fae6a",
  ansi1: "#d9649a",
};

const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();

function isGenericTitle(text) {
  if (!text) return true;
  const low = text.toLowerCase();
  if (low === "agy" || low === "claude" || low === "claude code" || low === "codex" || low === "zsh" || low === "bash") return true;
  if (/^[~/]|^[A-Za-z]:\\/.test(text) || text.includes("@")) return true;
  return false;
}

// "claude-opus-5-5" -> "Opus 5.5".
function modelName(id) {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(id ?? "");
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : id ?? null;
}

function rollupSpacePrs(spaceAgents, metaAgents) {
  const seen = new Map();
  for (const a of spaceAgents) {
    const prs = metaAgents[a.address]?.prs ?? [];
    for (const p of prs) {
      const key = `${p.repo}#${p.number}`;
      if (!seen.has(key)) seen.set(key, p);
    }
  }
  if (seen.size === 0) return null;
  let open = 0;
  let merged = 0;
  let ciFailed = false;
  for (const p of seen.values()) {
    if (p.state === "OPEN") {
      open++;
      if (p.ci === "FAILURE" || p.ci === "ERROR") ciFailed = true;
    } else if (p.state === "MERGED") {
      merged++;
    }
  }
  if (open === 0 && merged === 0) return null;
  return {
    total: seen.size,
    open,
    merged,
    ciFailed,
    color: open > 0 ? PR_OPEN_COLOR : PR_MERGED_COLOR,
    iconPath: open > 0 ? "mods/vantage-spaces/icons/pr-open.svg" : "mods/vantage-spaces/icons/pr-merged.svg",
  };
}

function spaceSubtitle(w, spaceAgents, metaAgents) {
  const namedTab = (w.tabs ?? []).find((tb) => tb.named && tb.name && !/^\d+$/.test(tb.name));
  if (namedTab) return namedTab.name;
  for (const a of spaceAgents) {
    const mt = metaAgents[a.address]?.title;
    if (mt && !isGenericTitle(mt)) return mt;
    const live = clean(a.title);
    if (!isGenericTitle(live)) return live;
  }
  return null;
}

function tabTitle(tb, tabAgents, tabPanes, metaAgents) {
  if (tb.named && tb.name && !/^\d+$/.test(tb.name)) return tb.name;
  for (const a of tabAgents) {
    const mt = metaAgents[a.address]?.title;
    if (mt && !isGenericTitle(mt)) return mt;
    const live = clean(a.title);
    if (!isGenericTitle(live)) return live;
  }
  for (const p of tabPanes) {
    const live = p.name || clean(p.title);
    if (!isGenericTitle(live)) return live;
  }
  return `Tab ${tb.index}`;
}

// Agent panes in a tab, each with its conversation title (session title, else live title, else program).
function conversations(tabPanes, ags, metaAgents) {
  return tabPanes
    .filter((p) => p.program?.agent)
    .map((p) => {
      const addr = ags.find((a) => a.pane === p.pane)?.address;
      const mt = addr ? metaAgents[addr]?.title : null;
      const live = clean(p.title);
      const title = p.name || (!isGenericTitle(mt) && mt) || (!isGenericTitle(live) && live) || p.program?.name || "Agent";
      return { p, title };
    });
}

export default class VantageSpaces extends View {
  init(_props, cx) {
    this.git = {};
    this.checked = {};
    this.unsure = new Set();
    this.pending = new Set();
    this.busy = {};
    this.ready = {};
    this.at = {};
    this.watching = new Set();
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.hovered = null;
    this.hoveredGroup = null;
    this.machines = [];
    this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
    for (const state of Object.values(this.reconnecting)) state.busy = false;
    this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]"));
    this.foldedSpaces = new Set(JSON.parse(localStorage.getItem("vantage.foldedSpaces") ?? "[]"));

    if (checking()) return;

    this.refreshMachines(cx);
    cx.timer.every(15000, (cx) => this.refreshMachines(cx));
    cx.timer.every(250, (cx) => this.checkNew(cx));
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes());
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id))) cx.notify();
  }

  due(now, sp, ps) {
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window().active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["machine", "ls", "--json"]);
        if (r.code === 0) this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary);
      } catch {}
      cx.notify();
    });
  }

  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        for (const key of keys) await this.check(key, cx);
      }
      const used = new Set(
        Object.values(this.git)
          .filter(Boolean)
          .map((g) => JSON.parse(g.repo))
          .filter(([on]) => !on)
          .map(([, repo]) => repo),
      );
      for (const repo of this.watching) if (!used.has(repo)) this.watching.delete(repo);
      this.refreshing = false;
      cx.notify();
    });
  }

  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      const r = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v2", "--branch"], {
        cwd,
        on,
      });
      if (r.code !== 0) {
        if (!/not a git repository/i.test(r.stderr)) this.unsure.add(key);
        this.git[key] = null;
        return;
      }
      const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on });
      const common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on });
      const repo = common.stdout.trim();
      const name = repo.endsWith("/.git") ? base(repo.slice(0, -5)) : base(repo).replace(/\.git$/, "");
      const info = {
        name,
        branch: null,
        ahead: 0,
        behind: 0,
        repo: JSON.stringify([on, repo]),
        linked: repo !== `${top.stdout.trim()}/.git`,
      };
      for (const line of r.stdout.split("\n")) {
        if (line.startsWith("# branch.head ")) info.branch = line.slice(14);
        else if (line.startsWith("# branch.ab ")) {
          const [a, b] = line.slice(12).split(" ");
          info.ahead = Math.abs(parseInt(a, 10)) || 0;
          info.behind = Math.abs(parseInt(b, 10)) || 0;
        }
      }
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    this.watching.add(repo);
    cx.spawn(async (cx) => {
      try {
        while (this.watching.has(repo)) {
          await watchFolder(repo);
          const mine = JSON.stringify([null, repo]);
          if (this.watching.has(repo)) {
            this.refreshGit(
              Object.keys(this.git).filter((k) => this.git[k]?.repo === mine),
              cx,
            );
          }
        }
      } catch {
        this.watching.delete(repo);
      }
    });
  }

  menu(w) {
    openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: w.id } } });
  }

  gitPill(g, name, t) {
    if (!g || props()?.branch_pill === false) return null;
    const raw = g.branch ?? "detached";
    const same = (a) => a.toLowerCase() === (name ?? "").toLowerCase();
    const whereBranch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    if (!whereBranch && !(g.ahead > 0) && !(g.behind > 0)) return null;
    return h_flex()
      .flex_none()
      .h(15)
      .px(5)
      .gap(3)
      .items_center()
      .rounded_full()
      .text_size(9.5)
      .bg(t.ansi3)
      .text_color(t.background)
      .when(Boolean(whereBranch), (el) => el.child(div().max_w(72).truncate().child(whereBranch)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().child(`↑${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().child(`↓${g.behind}`)));
  }

  prPill(prSummary) {
    if (!prSummary) return null;
    return h_flex()
      .flex_none()
      .gap(2)
      .items_center()
      .text_size(10.5)
      .text_color(prSummary.color)
      .child(svg(prSummary.iconPath).size(11).flex_none().text_color(prSummary.color))
      .child(String(prSummary.total))
      .when(prSummary.ciFailed, (el) => el.child(div().size(5).rounded(3).flex_none().bg(CI_FAIL_COLOR)));
  }

  spaceWithTabs(item, t, ps, ags, metaAgents) {
    const { w, g } = item;
    const colors = shared("space.colors") ?? {};
    const color = colors[w.id] ?? "ansi6";
    const fill = color.startsWith("#") ? color : MARK[color] ?? t[color];
    const folded = this.foldedSpaces.has(w.id);
    const pill = this.gitPill(g, w.name, t);
    const spaceAgents = ags.filter((a) => a.space === w.id);
    const spacePrs = folded ? rollupSpacePrs(spaceAgents, metaAgents) : null;
    const tabs = w.tabs ?? [];

    const head = h_flex()
      .id(`space-${w.id}`)
      .px(8)
      .h(30)
      .mt(3)
      .flex_none()
      .gap(6)
      .items_center()
      .rounded(7)
      .cursor_pointer()
      .when(w.active && folded, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("space.select", { id: w.id }))
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .size(18)
          .flex_none()
          .rounded(5)
          .bg(fill)
          .items_center()
          .justify_center()
          .text_size(10.5)
          .font_bold()
          .text_color("#ffffff")
          .child([...w.name][0]?.toUpperCase() ?? "?"),
      )
      .children(this.nameEl(item, t))
      .when(Boolean(pill), (el) => el.child(pill))
      .child(div().flex_1())
      .when(folded && Boolean(this.statusMark(w.status, t)), (el) => el.child(this.statusMark(w.status, t)))
      .when(Boolean(spacePrs), (el) => el.child(this.prPill(spacePrs)))
      .child(div().text_size(10.5).text_color(t.dim).child(String(tabs.length)))
      .child(
        div()
          .id(`space-newtab-${w.id}`)
          .size(18)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(4)
          .text_color(t.dim)
          .cursor_pointer()
          .hover((s) => s.bg(t.raised).text_color(t.foreground))
          .tooltip(`New tab in ${w.name}`)
          .on_click((_e, cx) => {
            cx.stop_propagation();
            run("space.select", { id: w.id });
            run("tab.new", {});
          })
          .child(svg("mods/workspace-chrome/plus.svg").size(11)),
      )
      .child(
        div()
          .id(`space-fold-${w.id}`)
          .size(18)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(4)
          .cursor_pointer()
          .hover((s) => s.bg(t.raised))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            folded ? this.foldedSpaces.delete(w.id) : this.foldedSpaces.add(w.id);
            localStorage.setItem("vantage.foldedSpaces", JSON.stringify([...this.foldedSpaces]));
            cx.notify();
          })
          .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).text_color(t.dim)),
      );

    if (folded) return [head];

    const children = tabs.flatMap((tb) => {
      const on = w.active && tb.active;
      const tabAgents = spaceAgents.filter((a) => a.tab === tb.id);
      const tabPanes = ps.filter((p) => p.tab === tb.id);
      const select = () => {
        run("space.select", { id: w.id });
        run("tab.select", { id: tb.id });
      };
      const convs = tb.named ? [] : conversations(tabPanes, ags, metaAgents);
      if (convs.length < 2) {
        const agentPane = tabPanes.find((p) => p.program?.agent);
        const addr = ags.find((a) => a.pane === agentPane?.pane)?.address ?? tabAgents[0]?.address;
        return [
          this.tabRow(t, w, {
            id: `tab-${tb.id}`,
            on,
            bright: on,
            title: tabTitle(tb, tabAgents, tabPanes, metaAgents),
            splitCount: tb.panes,
            pane: agentPane,
            meta: metaAgents[addr],
            status: tb.status,
            prSummary: rollupSpacePrs(tabAgents, metaAgents),
            onClick: select,
          }),
        ];
      }
      // A split tab with several conversations: one row per conversation pane.
      return convs.map(({ p, title }, i) =>
        this.tabRow(t, w, {
          id: `pane-${p.pane}`,
          on,
          bright: on && p.focused,
          title,
          splitCount: i === 0 ? tb.panes : 0,
          indent: i > 0,
          pane: p,
          meta: metaAgents[ags.find((a) => a.pane === p.pane)?.address],
          status: p.status,
          prSummary: rollupSpacePrs(
            tabAgents.filter((a) => a.pane === p.pane),
            metaAgents,
          ),
          onClick: () => {
            select();
            run("pane.focus", { pane: p.pane });
          },
        }),
      );
    });

    return [head, ...children];
  }

  // A conversation row: status at the left (spinner working, dot unread/needs you), the program's
  // icon, the title, and under it the model and how much context is left.
  tabRow(t, w, r) {
    const model = modelName(r.meta?.model);
    const left = r.meta?.contextLeft;
    const prog = r.pane?.program;
    return h_flex()
      .id(r.id)
      .ml(16)
      .pl(r.indent ? 22 : 6)
      .pr(7)
      .h(model ? 38 : 27)
      .flex_none()
      .gap(6)
      .items_center()
      .rounded_r(7)
      .border_l(1.5)
      .border_color(r.on ? t.accent : t.border)
      .cursor_pointer()
      .when(r.on, (el) => el.bg(t.selected))
      .when(!r.on, (el) => el.hover((s) => s.bg(t.hover)))
      .tooltip(`${w.name} · ${r.title}`)
      .on_click(r.onClick)
      .on_mouse_down("right", () => this.menu(w))
      .child(h_flex().w(12).flex_none().justify_center().child(this.indicator(r.status, t)))
      .when(Boolean(prog?.icon), (el) =>
        el.child(prog.tint ? svg(prog.icon).size(14).flex_none().text_color(t.muted) : image(prog.icon).w(14).h(14).flex_none()),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(1)
          .child(div().truncate().text_size(12.5).text_color(r.bright ? t.foreground : t.muted).child(r.title))
          .when(Boolean(model), (el) =>
            el.child(
              h_flex()
                .gap(4)
                .text_size(10.5)
                .text_color(t.dim)
                .child(model)
                .when(left != null, (el) =>
                  el.child("·").child(div().text_color(t[left > 50 ? "ansi2" : left > 20 ? "ansi3" : "ansi1"]).child(`${left}%`)),
                ),
            ),
          ),
      )
      .when(r.splitCount > 1, (el) =>
        el.child(
          h_flex()
            .flex_none()
            .gap(2)
            .items_center()
            .text_size(10)
            .text_color(t.dim)
            .tooltip(`${r.splitCount} split panes`)
            .child(svg("mods/vantage-spaces/icons/split.svg").size(10).flex_none().text_color(t.dim))
            .child(String(r.splitCount)),
        ),
      )
      .when(r.status === "blocked", (el) => el.child(this.statusMark("blocked", t)))
      .when(Boolean(r.prSummary), (el) => el.child(this.prPill(r.prSummary)));
  }

  indicator(st, t) {
    if (st === "working") return svg("mods/workspace-chrome/spinner.svg").size(11).flex_none().text_color(t.working).spin(900);
    if (st === "blocked") return div().size(8).rounded(4).flex_none().bg(t.blocked);
    if (st === "done") return div().size(7).rounded(4).flex_none().bg(t.done);
    return div().size(7);
  }

  statusMark(st, t) {
    if (st === "working") return svg("mods/workspace-chrome/spinner.svg").size(11).flex_none().text_color(t.working).spin(900);
    if (st === "blocked")
      return div()
        .flex_none()
        .px(5)
        .h(15)
        .flex()
        .items_center()
        .rounded(4)
        .bg(t.blocked + "26")
        .text_size(9.5)
        .font_semibold()
        .text_color(t.blocked)
        .child("Needs you");
    if (st === "done") return div().size(6).flex_none().rounded(3).bg(t.done);
    return null;
  }

  nameEl(item, t) {
    return [
      div().min_w(0).truncate().font_medium().text_color(t.foreground).child(item.w.name),
      item.n ? div().flex_none().text_size(10.5).text_color(t.dim).child(`#${item.n}`) : null,
    ].filter(Boolean);
  }

  compact({ w }, t) {
    const colors = shared("space.colors") ?? {};
    const color = colors[w.id] ?? "ansi6";
    const fill = color.startsWith("#") ? color : MARK[color] ?? t[color];
    const big = (find(layout(), "sidebar")?.size?.px ?? 0) >= 70;
    return h_flex()
      .id(`space-${w.id}`)
      .size(big ? 40 : 28)
      .flex_none()
      .my(2)
      .items_center()
      .justify_center()
      .rounded(big ? 9 : 6)
      .when(w.active, (el) => el.bg(t.selected))
      .when(!w.active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => run("space.select", { id: w.id }))
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .size(big ? 28 : 18)
          .flex_none()
          .rounded(big ? 7 : 5)
          .bg(fill)
          .items_center()
          .justify_center()
          .text_size(big ? 14 : 10.5)
          .font_bold()
          .text_color("#ffffff")
          .child([...w.name][0]?.toUpperCase() ?? "?"),
      );
  }

  render() {
    const t = theme();
    const collapsed = narrow();
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const sp = spaces();
    const ps = panes();
    const ags = agents();
    const metaAgents = shared("vantage.agentsMeta")?.agents ?? {};

    const ids = new Set(sp.map((p) => p.id));
    const kept = Object.fromEntries(Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(shared("space.colors") ?? {}).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = (c) => Object.values(kept).filter((v) => v === c).length;
      kept[p.id] = palette.reduce((best, c) => (uses(c) < uses(best) ? c : best));
      changed = true;
    }
    if (changed) setShared("space.colors", kept);

    // Spaces sharing a name get #1, #2 so they can be told apart.
    const same = {};
    for (const w of sp) (same[`${w.machine ?? ""}::${w.name}`] ??= []).push(w.id);
    const nth = (w) => {
      const ids = same[`${w.machine ?? ""}::${w.name}`];
      return ids.length > 1 ? ids.indexOf(w.id) + 1 : 0;
    };
    const items = sp.map((w, i) => ({ w, i, n: nth(w), g: this.git[where(w, ps)] ?? null }));
    let contentRows;
    if (collapsed) {
      contentRows = items.map((it) => this.compact(it, t));
    } else {
      contentRows = items.flatMap((it) => this.spaceWithTabs(it, t, ps, ags, metaAgents));
    }

    return v_flex()
      .size_full()
      .min_h(0)
      .rounded(13)
      .overflow_hidden()
      .bg(t.chrome)
      .text_size(12.5)
      .when(collapsed, (el) => el.pt(10))
      .child(
        h_flex()
          .h(32)
          .when(collapsed, (el) => el.justify_center())
          .when(!collapsed, (el) => el.pl(14).pr(8).justify_between())
          .items_center()
          .text_size(11.5)
          .text_color(t.dim)
          .when(!collapsed, (el) => el.child("Spaces"))
          .child(
            div()
              .id("space-new")
              .size(24)
              .flex_none()
              .flex()
              .items_center()
              .justify_center()
              .rounded(6)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .tooltip("New space")
              .on_click(() => run("space.new", newSpaceArgs(null)))
              .child(svg("mods/workspace-chrome/plus.svg").size(13)),
          ),
      )
      .child(
        v_flex()
          .id("spaces-list")
          .flex_1()
          .min_h(0)
          .px(collapsed ? 0 : 6)
          .when(collapsed, (el) => el.items_center())
          .pb(10)
          .overflow_y_scrollbar()
          .mode("always")
          .children(contentRows),
      );
  }
}
