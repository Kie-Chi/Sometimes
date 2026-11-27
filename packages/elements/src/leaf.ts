import { createRandom } from "@sometimes/seed";
import { KAI, SERIF } from "@sometimes/stage";
import { decode, glyphPath } from "@sometimes/strokes";
import { css, html, nothing, unsafeCSS } from "lit";
import { unsafeSVG } from "lit/directives/unsafe-svg.js";

export type Live = {
  date: string;
  question: string;
  closesAt: string;
  counts: { fragments: number; sites: number };
  hotWords: { text: string; count: number }[];
  recentGlyphs: { char: string | null; strokes: number[][] }[];
};
export type Closed = {
  closed: true;
  date: string;
  message: string;
  stats: { fragments: number; contributors: number };
};
/** What a calendar leaf shows for a day without a composed page. */
export type Leaf =
  | { kind: "live" | "next"; live: Live }
  | { kind: "closed"; closed: Closed }
  | { kind: "binding" | "missing" | "loading"; date: string };

const MON = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];

export const leafDate = (v: Leaf) => ("live" in v ? v.live.date : "closed" in v ? v.closed.date : v.date);

/**
 * Seeded nudge for one element of the live leaf: the layout is fixed, positions drift a little.
 * Same date and key always give the same offset (NFR-4), so polling never makes words jump and a
 * new word never moves the others.
 */
export function nudge(date: string, key: string, dx: number, dy: number, rot: number): string {
  const r = createRandom(`sometimes:${date}:live`).fork(key);
  const f = (a: number) => r.range(-a, a).toFixed(2);
  return `transform:translate(${f(dx)}cqw,${f(dy)}cqw) rotate(${f(rot)}deg)`;
}

const glyphKey = (g: Live["recentGlyphs"][number]) =>
  `g:${g.char ?? ""}:${(g.strokes[0] ?? []).slice(0, 6).join(",")}`;

/** A full calendar leaf (site calendar, submit widget and the live image share it). */
export function leafView(v: Leaf, today?: string) {
  const date = leafDate(v);
  if (!date) return html`<div class="leafbox"><div class="leaf"></div></div>`;
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  const wd = "日一二三四五六"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const tag = v.kind === "next" ? "明天" : v.kind === "closed" ? "休刊" : date === today ? "今天" : "";
  const n = (key: string, dx: number, dy: number, rot: number) => nudge(date, key, dx, dy, rot);
  let q: unknown = nothing;
  let mid: unknown = nothing;
  let foot = "";
  if (v.kind === "live" || v.kind === "next") {
    const l = v.live;
    q = l.question;
    if (v.kind === "live") {
      mid = html`<div class="words" style=${n("words", 1.5, 1, 1)}>${l.hotWords.map((w) => html`<span style="font-size:${4 + Math.min(5, w.count * 0.6)}cqw;${n(`w:${w.text}`, 2, 1.5, 4)}">${w.text}</span>`)}</div>
        <div class="glyphs" style=${n("glyphs", 1.5, 1, 1)}>${l.recentGlyphs.map((g) => html`<svg viewBox="0 0 256 256" class="g" style=${n(glyphKey(g), 1.5, 1.5, 6)}>${unsafeSVG(`<path d="${glyphPath(decode(g.strokes))}" fill="currentColor"/>`)}</svg>`)}</div>`;
      if (l.counts.fragments) foot = `${l.counts.fragments} 片`;
    }
  } else if (v.kind === "binding") q = "正在装订";
  else if (v.kind === "closed") q = v.closed.message;
  else if (v.kind === "missing") q = "没有出版";
  return html`<div class="leafbox"><div class="leaf">
    <div class="lm"><span>有时</span><em>${tag}</em></div>
    <div class="ld" style=${n("date", 1.5, 1, 1.5)}>${d}</div>
    <div class="lw">${MON[m - 1]}月 · 星期${wd}</div>
    <div class="lq" style=${n("question", 2, 1, 1.5)}>${q}</div>
    ${mid}
    <div class="lf">${foot}</div>
  </div></div>`;
}

export const leafStyles = css`
  .leafbox { container-type: inline-size; height: 100% }
  .leaf { box-sizing: border-box; height: 100%; display: flex; flex-direction: column; align-items: flex-start; text-align: left; padding: 9cqw 9cqw 7cqw; color: #1b1b1b; font-family: ${unsafeCSS(SERIF)}; overflow: hidden }
  .lm { align-self: stretch; display: flex; justify-content: space-between; font-size: 3.2cqw; letter-spacing: .4em; color: #8b8377 }
  .lm em { font-style: normal; color: #b8381f }
  .ld { font: 300 46cqw/.9 ${unsafeCSS(SERIF)}; margin: 7cqw 0 0 -1.5cqw; letter-spacing: -.04em }
  .lw { font-size: 3.8cqw; letter-spacing: .3em; color: #6b655c; margin-top: 3cqw }
  .lq { font: 5.6cqw/1.6 ${unsafeCSS(KAI)}; margin-top: 9cqw; max-width: 82% }
  .leaf .words { display: flex; flex-wrap: wrap; justify-content: flex-start; max-width: 88%; align-items: baseline; margin-top: 6cqw; gap: 1.5cqw 3.5cqw; color: #3b3631; font-family: ${unsafeCSS(KAI)} }
  .leaf .words span { display: inline-block }
  .leaf .glyphs { display: flex; gap: 2cqw; margin-top: 5cqw }
  .leaf .g { width: 9cqw; height: 9cqw }
  .lf { margin-top: auto; align-self: flex-end; font-size: 3.4cqw; letter-spacing: .1em; color: #8b8377 }
`;
