// Vantage toast: Herdr's bottom-right notification for the vantage layout (layout root "toast").
// For an agent it names the conversation (vantage-agents' session title), says whether it needs you
// or is done, and shows the question it asks or how its reply began, read off its screen.
// Click: go to the agent and dismiss. Any other notification looks like Herdr's stock `toast`
// (plain() is copied from it, Apache-2.0); words.js is from munza/herdr-mods better-alerts (Apache-2.0).

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, theme, panes, spaces, agents, shared, hc, checking } from "herdr";
import { question, result } from "./words.js";

const DOT = { error: "blocked", warning: "working", success: "done", info: "accent" };
const STATUS = { blocked: "Needs you", done: "Done" };

const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
const generic = (s, terminal) =>
  !s || s === terminal || /^(agy|claude|claude code|codex|zsh|bash)$/i.test(s) || /^[~/]/.test(s) || s.includes("@");

const agentTerminal = (p) => (p?.action?.name === "agent.focus" ? p.action.args?.terminal ?? null : null);

export default class Toast extends View {
  init(_props, cx) {
    this.said = null;
    const terminal = agentTerminal(props());
    if (!terminal || checking()) return;
    this.status = agents().find((a) => a.address === terminal)?.status ?? null;
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["read", terminal, "--lines", "80"]);
        if (r?.code === 0) this.said = this.status === "blocked" ? question(r.stdout) : result(r.stdout);
      } catch {}
      cx.notify();
    });
  }

  click(p) {
    if (p.action?.name) run(p.action.name, p.action.args ?? {});
    closeOverlay(p.overlay);
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const terminal = agentTerminal(p);
    if (!terminal) return this.plain(p, t);

    const pane = panes().find((x) => x.terminal === terminal);
    const space = pane && spaces().find((s) => s.tabs?.some((tb) => tb.id === pane.tab));
    const meta = shared("vantage.agentsMeta")?.agents?.[terminal]?.title;
    const live = clean(pane?.title);
    const title = (!generic(meta, terminal) && meta) || (!generic(live, terminal) && live) || p.title || "";
    const status = STATUS[this.status] ? this.status : /needs you/i.test(p.title ?? "") ? "blocked" : "done";
    const color = t[status];
    const detail = [space?.name, this.said].filter(Boolean).join(" · ") || p.body || "";
    const prog = pane?.program;
    const icon = p.icon
      ? image(p.icon).w(16).h(16).flex_none()
      : prog?.icon
        ? prog.tint
          ? svg(prog.icon).size(16).flex_none().text_color(t.muted)
          : image(prog.icon).w(16).h(16).flex_none()
        : null;

    return h_flex()
      .id("toast")
      .size_full()
      .pl(12)
      .pr(14)
      .gap(10)
      .items_center()
      .bg(t.popover)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => this.click(p))
      .child(div().w(3).h(34).rounded(2).flex_none().bg(color))
      .when(Boolean(icon), (el) => el.child(icon))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(3)
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(div().flex_1().min_w(0).truncate().font_semibold().text_size(13).text_color(t.foreground).child(title))
              .child(
                div()
                  .flex_none()
                  .px(6)
                  .h(17)
                  .flex()
                  .items_center()
                  .rounded(5)
                  .bg(color + "26")
                  .text_size(10.5)
                  .font_semibold()
                  .text_color(color)
                  .child(STATUS[status]),
              ),
          )
          .when(Boolean(detail), (el) => el.child(div().truncate().text_size(12).text_color(t.muted).child(detail))),
      );
  }

  // Herdr's stock toast, for notifications that aren't about an agent.
  plain(p, t) {
    const login = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/.exec(p.body ?? "");
    const command = login ? `hc machine login ${login[1]}` : null;
    const text = (value) =>
      p.fitHeight ? div().child(value) : div().truncate().child(typeof value === "string" ? value.split("\n", 1)[0] : value);
    return h_flex()
      .id("toast")
      .when(p.fitHeight, (el) => el.w_full().min_h(70).flex_none().py(12))
      .when(!p.fitHeight, (el) => el.size_full())
      .px(18)
      .gap(12)
      .items_center()
      .bg(t.popover)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => this.click(p))
      .child(p.icon ? image(p.icon).w(18).h(18).flex_none() : div().size(8).rounded(4).flex_none().bg(t[DOT[p.level] ?? "accent"]))
      .child(
        v_flex()
          .flex_1()
          .overflow_hidden()
          .child(text(login ? `${login[1]} needs a login: run` : p.title ?? "").font_semibold().text_size(13).text_color(t.foreground))
          .when(!login && Boolean(p.body), (el) => el.child(text(p.body).text_size(12).text_color(t.muted)))
          .when(Boolean(login), (el) =>
            el.child(
              h_flex()
                .gap(8)
                .items_center()
                .child(div().flex_1().min_w(0).truncate().tooltip(command).text_size(12).text_color(t.muted).child(command))
                .child(
                  div()
                    .id("toast-login-copy")
                    .flex_none()
                    .px(6)
                    .py(3)
                    .rounded(4)
                    .bg(t.raised)
                    .text_size(12)
                    .text_color(t.foreground)
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hover))
                    .on_click((_e, cx) => {
                      cx.stop_propagation();
                      cx.write_to_clipboard(command);
                      this.copied = true;
                      cx.notify();
                    })
                    .child(this.copied ? "Copied" : "Copy"),
                ),
            ),
          ),
      );
  }
}
