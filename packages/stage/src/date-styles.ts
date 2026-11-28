import type { Rasterizer } from "@sometimes/field";
import type { Random } from "@sometimes/seed";
import { DATE_WEIGHTS, type DateStyleId, type FontRole } from "@sometimes/spec";
import { type Ctx, esc } from "./components";
import type { DatePrep, StageData, StageLayer } from "./types";

/** At most this many dots for dots@1; beyond it a dot stands for several contributors. */
export const MAX_DATE_DOTS = 1500;
/** Raster cell of the day outline in canvas px. */
const CELL = 3;

export interface PrepareCtx {
  w: number;
  h: number;
  params: Record<string, unknown>;
  data: StageData;
  /** Fragment ids of every contributor, in a stable order. */
  contributors: string[][];
  raster: Rasterizer;
  rnd: Random;
  font(font: unknown, role: FontRole): string;
  layer: StageLayer;
}

export interface DateDrawer {
  /** Work done once at assembly (with a rasterizer), stored on the layer. */
  prepare?(c: PrepareCtx): DatePrep;
  /** Markup of the date inside its box. A figure hero marks its numeral with data-fig (L9). */
  draw(l: StageLayer, c: Ctx, p: Record<string, unknown>): string;
}

const svg = (w: number, h: number, body: string, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="position:absolute;inset:0;overflow:visible">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;

/** Day numeral width per 1px of font size (two digits are narrower per digit in most faces). */
const em = (s: string) => [...s].length * 0.58;
const weightOf = (p: Record<string, unknown>, d: keyof typeof DATE_WEIGHTS) =>
  DATE_WEIGHTS[(p.weight as keyof typeof DATE_WEIGHTS) ?? d];

/** Month, weekday, lunar date (optional) and the solar term on its first day. */
function infoLines(l: StageLayer, { theme: C, data }: Ctx) {
  const a = data.almanac;
  const term = a.jieqi.dayIndex === 1 ? a.jieqi.current : "";
  return [
    `<b style="font-size:34px;font-weight:600">${data.date.monthCn}</b>`,
    data.date.weekdayCn,
    l.props.lunar
      ? `<span style="font-size:22px;color:${C.muted}">农历${a.lunar.month}${a.lunar.day}</span>`
      : "",
    term ? `<span style="font-size:22px;color:${C.muted};letter-spacing:.3em">${term}</span>` : "",
  ].filter(Boolean);
}

/** One line of note text under an outline style. */
const noteLine = (c: Ctx, end: boolean) =>
  `<div style="position:absolute;left:0;right:0;bottom:0;text-align:${end ? "right" : "left"};font:24px ${c.font(undefined, "note")};letter-spacing:.2em;color:${c.theme.muted};white-space:nowrap">${c.data.date.monthCn} ${c.data.date.weekdayCn}</div>`;
const NOTE_H = 44;

/** A numeral on an explicit baseline (the box is the figure, not the font's line box). */
function figure(text: string, fs: number, font: string, weight: number, end: boolean) {
  const f = Math.max(20, Math.floor(fs));
  const W = Math.ceil(f * em(text));
  const H = Math.ceil(f * 0.74);
  return `<svg data-fig="${f}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;flex:none;overflow:visible"><text x="${end ? W : 0}" y="${H}" text-anchor="${end ? "end" : "start"}" letter-spacing="${-0.03 * f}" font-family="${font}" font-size="${f}" font-weight="${weight}" fill="currentColor">${esc(text)}</text></svg>`;
}

/** The day as an outline (stroke only), sized like the rasterized mask. */
function outline(c: Ctx, day: string, w: number, h: number, size: number, fill = "none") {
  return `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" dominant-baseline="central" font-family="${c.font(undefined, "day")}" font-weight="900" font-size="${size.toFixed(1)}" fill="${fill}" stroke="${c.theme.muted}" stroke-width="1.5" stroke-opacity=".5">${day}</text>`;
}

/** Estimated fit size of the day outline (the stage re-measures nothing; prepare stores the real one). */
const outlineSize = (day: string, w: number, h: number) => Math.min(h / 0.74, w / em(day));

const CN_WEEK = ["一", "二", "三", "四", "五", "六", "日"];
const MONTH_NAMES = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
];

export const DATE_DRAWERS = {
  "numeral@1": {
    draw(l, c, p) {
      const [, , w, h] = l.box;
      const end = l.props.align === "end";
      const day = String(c.data.date.day);
      const info = p.info ?? "side";
      const font = c.font(l.props.font, "day");
      const wt = weightOf(p, "light");
      const lines = infoLines(l, c);
      const side = (extra: string) =>
        `<div style="font:26px/1.6 ${c.font(undefined, "note")};letter-spacing:.12em;white-space:nowrap;text-align:${end ? "right" : "left"};${extra}">${lines.join("<br>")}</div>`;
      if (info === "none") return figure(day, Math.min(h / 0.76, w / em(day)), font, wt, end);
      if (info === "flank") {
        // Centred: month and weekday on small tags above and below, lunar date and year in columns.
        const { theme: C, data } = c;
        const a = data.almanac;
        const note = c.font(undefined, "note");
        const [TAG, COL, GAP] = [64, 34, 44];
        const fs = Math.min((h - 2 * TAG) / 0.76, (w - 2 * (COL + GAP)) / em(day));
        const term = a.jieqi.dayIndex === 1 ? `　${a.jieqi.current}` : "";
        const tag = (t: string) =>
          `<span style="display:inline-block;border:1.5px solid ${C.muted};border-radius:99px;padding:2px 22px;font:22px ${note};letter-spacing:.3em;color:${C.muted};white-space:nowrap">${t}</span>`;
        const col = (t: string) =>
          `<div style="writing-mode:vertical-rl;width:${COL}px;padding-top:${Math.round(fs * 0.1)}px;font:24px ${note};letter-spacing:.35em;color:${C.muted};white-space:nowrap">${t}</div>`;
        return `<div style="display:flex;flex-direction:column;align-items:center;gap:24px">${tag(data.date.monthCn)}<div style="display:flex;align-items:flex-start;gap:${GAP}px">${col(`农历　${a.lunar.month}${a.lunar.day}`)}${figure(day, fs, font, wt, false)}${col(`${a.lunar.yearGanzhi}${a.lunar.zodiac}年${term}`)}</div>${tag(data.date.weekdayCn)}</div>`;
      }
      if (info === "side") {
        const fs = Math.min(h / 0.76, (w - 170) / em(day));
        return `<div style="display:flex;flex-direction:${end ? "row-reverse" : "row"};align-items:flex-start;gap:22px;height:100%">${figure(day, fs, font, wt, end)}${side("")}</div>`;
      }
      const infoH = 60 + (lines.length - 1) * 42;
      const fs = Math.min((h - infoH) / 0.78, w / em(day));
      return `<div style="display:flex;flex-direction:column;align-items:${end ? "flex-end" : "flex-start"};height:100%">${figure(day, fs, font, wt, end)}${side("margin-top:14px")}</div>`;
    },
  },
  "vertical@1": {
    draw(l, c) {
      const [, , w, h] = l.box;
      const end = l.props.align === "end";
      const chars = [...c.data.date.dayCn, "日"];
      const n = chars.length;
      const f = Math.max(20, Math.floor(Math.min(w - 82, (h * 0.97) / n)));
      const font = c.font(l.props.font, "day");
      const body = chars
        .map(
          (ch, i) =>
            `<text x="${f / 2}" y="${((i + 0.86) * f).toFixed(1)}" text-anchor="middle" font-family="${font}" font-size="${f}" fill="currentColor">${esc(ch)}</text>`,
        )
        .join("");
      const fig = `<svg data-fig="${f}" width="${f}" height="${Math.ceil(f * n)}" viewBox="0 0 ${f} ${Math.ceil(f * n)}" style="display:block;flex:none;overflow:visible">${body}</svg>`;
      const col = `<div style="writing-mode:vertical-rl;font:24px/1.6 ${c.font(undefined, "note")};letter-spacing:.2em;white-space:nowrap">${infoLines(l, c).join("　")}</div>`;
      return `<div style="display:flex;flex-direction:${end ? "row-reverse" : "row"};gap:18px;height:100%">${fig}${col}</div>`;
    },
  },
  "words@1": {
    draw(l, c, p) {
      const [, , w, H] = l.box;
      const h = p.info === false ? H : H - NOTE_H;
      const day = String(c.data.date.day);
      const size = outlineSize(day, w, h);
      const words = c.data.words.length ? c.data.words : [{ text: c.data.date.dayCn, srcs: [] }];
      const id = `${c.uid}-${l.id}-clip`;
      const fs = 22;
      const step = 26;
      let rows = "";
      let k = 0;
      for (let y = step * 0.8; y < h; y += step) {
        let x = (Math.floor(y / step) % 2) * 11;
        let line = "";
        while (x < w) {
          const wd = words[k++ % words.length]!;
          line += `<tspan data-src="${esc(wd.srcs.join(" "))}">${esc(wd.text)}</tspan> `;
          x += ([...wd.text].length + 0.5) * fs;
        }
        rows += `<text x="${(Math.floor(y / step) % 2) * 11}" y="${y.toFixed(0)}" font-size="${fs}" font-family="${c.font(l.props.font, "text")}" fill="currentColor">${line}</text>`;
      }
      const clip = `<clipPath id="${id}">${outline(c, day, w, h, size, "#000")}</clipPath>`;
      return (
        svg(w, h, `${outline(c, day, w, h, size)}<g clip-path="url(#${id})">${rows}</g>`, clip) +
        (p.info === false ? "" : noteLine(c, l.props.align === "end"))
      );
    },
  },
  "dots@1": {
    prepare({ w, h: H, params, data, contributors, raster, rnd, font }) {
      const h = params.info === false ? H : H - NOTE_H;
      const day = String(data.date.day);
      const gw = Math.ceil(w / CELL);
      const gh = Math.ceil(h / CELL);
      const alpha = raster.text(day, gw, gh, font(undefined, "day"), 900);
      const inside: number[] = [];
      for (let i = 0; i < gw * gh; i++) if (alpha[i]! > 127) inside.push(i);
      const groups = Math.min(contributors.length, MAX_DATE_DOTS);
      if (!groups || !inside.length) return { p: [], srcs: [] };
      // Every contributor gets a dot (several per dot above the cap), spread evenly over the outline.
      const srcs = Array.from({ length: groups }, (_, g) =>
        contributors
          .filter((_, i) => i % groups === g)
          .flat()
          .join(" "),
      );
      const stride = inside.length / groups;
      const p: number[] = [];
      for (let g = 0; g < groups; g++) {
        const cell = inside[Math.floor(g * stride + rnd.range(0, stride))]!;
        p.push(
          +(((cell % gw) + rnd.range(0.2, 0.8)) * CELL).toFixed(1),
          +((Math.floor(cell / gw) + rnd.range(0.2, 0.8)) * CELL).toFixed(1),
        );
      }
      return { p, srcs, size: outlineSize(day, w, h) };
    },
    draw(l, c, p) {
      const [, , w, H] = l.box;
      const h = p.info === false ? H : H - NOTE_H;
      const day = String(c.data.date.day);
      const prep = l.date ?? {};
      const pts = prep.p ?? [];
      const n = pts.length / 2;
      // Fewer people, bigger dots: the outline should read at 30 as at 3000.
      const r = Math.max(2, Math.min(9, Math.sqrt((w * h * 0.25) / Math.max(1, n)) * 0.32));
      let dots = "";
      for (let i = 0; i < n; i++)
        dots += `<circle data-src="${esc(prep.srcs![i]!)}" cx="${pts[2 * i]}" cy="${pts[2 * i + 1]}" r="${r.toFixed(1)}" fill="currentColor" opacity="${(0.55 + ((i * 37) % 40) / 100).toFixed(2)}"/>`;
      return (
        svg(w, h, outline(c, day, w, h, prep.size ?? outlineSize(day, w, h)) + dots) +
        (p.info === false ? "" : noteLine(c, l.props.align === "end"))
      );
    },
  },
  "month@1": {
    draw(l, c, p) {
      const [, , w, h] = l.box;
      const { year, month, day, monthCn } = c.data.date;
      const mon = p.weekStart !== "sun";
      const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
      const lead = mon ? (first + 6) % 7 : first;
      const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const rows = Math.ceil((lead + days) / 7);
      const headH = 64;
      const cw = w / 7;
      const ch = (h - headH - 40) / rows;
      const note = c.font(undefined, "note");
      const fig = c.font(l.props.font, "day");
      const names = mon ? CN_WEEK : ["日", ...CN_WEEK.slice(0, 6)];
      let body = `<text x="0" y="40" font-family="${note}" font-size="34" font-weight="600" fill="currentColor">${monthCn}</text><text x="${w}" y="40" text-anchor="end" font-family="${note}" font-size="22" fill="${c.theme.muted}" letter-spacing="4">${c.data.date.weekdayCn}</text>`;
      names.forEach((n, i) => {
        body += `<text x="${(i + 0.5) * cw}" y="${headH + 22}" text-anchor="middle" font-family="${note}" font-size="20" fill="${c.theme.muted}">${n}</text>`;
      });
      const fs = Math.max(20, Math.min(30, ch * 0.42));
      for (let d = 1; d <= days; d++) {
        const k = lead + d - 1;
        const x = (k % 7) * cw + cw / 2;
        const y = headH + 40 + Math.floor(k / 7) * ch + ch / 2;
        if (d === day) {
          const r = Math.min(cw, ch) * 0.48;
          body += `<circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${c.theme.accent}"/><text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-family="${fig}" font-size="${(r * 1.05).toFixed(0)}" font-weight="700" fill="${c.theme.paper}">${d}</text>`;
        } else
          body += `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-family="${fig}" font-size="${fs.toFixed(0)}" fill="currentColor" opacity="${d < day ? 0.45 : 0.85}">${d}</text>`;
      }
      return svg(w, h, body);
    },
  },
  "postmark@1": {
    draw(l, c) {
      const [, , w, h] = l.box;
      const R = Math.min(w, h) / 2 - 4;
      const [cx, cy] = [w / 2, h / 2];
      const col = c.theme.accent;
      // The rim carries the lunar date and weekday; the name and number are the mark's job.
      const { year, month, day, weekdayCn } = c.data.date;
      const lunar = `农历${c.data.almanac.lunar.month}${c.data.almanac.lunar.day}`;
      const font = c.font(l.props.font, "note");
      const band = R * 0.34;
      const arc = (r: number, top: boolean) =>
        top
          ? `M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy}`
          : `M${cx - r} ${cy} A${r} ${r} 0 0 0 ${cx + r} ${cy}`;
      const id = `${c.uid}-${l.id}`;
      const ring = R * 0.72;
      const ts = Math.max(20, R * 0.2);
      const defs = `<path id="${id}-t" d="${arc(ring, true)}"/><path id="${id}-b" d="${arc(ring + ts * 0.7, false)}"/>`;
      const two = (n: number) => String(n).padStart(2, "0");
      const big = Math.max(20, R * 0.3);
      const body = `<g fill="none" stroke="${col}"><circle cx="${cx}" cy="${cy}" r="${R}" stroke-width="5"/><circle cx="${cx}" cy="${cy}" r="${R - 12}" stroke-width="1.5"/><line x1="${cx - Math.sqrt((R - 12) ** 2 - band ** 2)}" y1="${cy - band}" x2="${cx + Math.sqrt((R - 12) ** 2 - band ** 2)}" y2="${cy - band}" stroke-width="2"/><line x1="${cx - Math.sqrt((R - 12) ** 2 - band ** 2)}" y1="${cy + band}" x2="${cx + Math.sqrt((R - 12) ** 2 - band ** 2)}" y2="${cy + band}" stroke-width="2"/></g><g fill="${col}" font-family="${font}"><text font-size="${ts.toFixed(0)}" letter-spacing="${(ts * 0.6).toFixed(0)}" text-anchor="middle"><textPath href="#${id}-t" startOffset="50%">${weekdayCn}</textPath></text><text font-size="${(ts * 0.8).toFixed(0)}" letter-spacing="3" text-anchor="middle"><textPath href="#${id}-b" startOffset="50%">${lunar}</textPath></text><text data-fig="${big.toFixed(0)}" x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-size="${big.toFixed(0)}" font-weight="700" letter-spacing="2">${year}.${two(month)}.${two(day)}</text></g>`;
      return svg(w, h, body, defs);
    },
  },
  "masthead@1": {
    draw(l, c, p) {
      const [, , w, h] = l.box;
      // The masthead's name and issue number are the mark's job; this is the date line only.
      const { month, day, weekdayCn } = c.data.date;
      const a = c.data.almanac;
      const note = c.font(undefined, "note");
      const text = `${month}·${String(day).padStart(2, "0")}`;
      const fs = Math.min((h - 70) / 0.74, w / em(text));
      const foot = `<div style="font:24px ${note};letter-spacing:.2em;color:${c.theme.muted};white-space:nowrap;margin-top:18px">${weekdayCn}　农历${a.lunar.month}${a.lunar.day}</div>`;
      return `<div style="display:flex;flex-direction:column;height:100%"><div>${figure(text, fs, c.font(l.props.font, "day"), weightOf(p, "regular"), false)}</div>${foot}</div>`;
    },
  },
  "monthname@1": {
    draw(l, c, p) {
      const [, , w, h] = l.box;
      const { theme: C, data } = c;
      const end = l.props.align === "end";
      const a = data.almanac;
      const day = String(data.date.day).padStart(2, "0");
      const font = c.font(l.props.font, "day");
      const wt = weightOf(p, "regular");
      const SIDE = 190;
      const name = `(${MONTH_NAMES[data.date.month - 1]})`;
      const fs = Math.min((h - 80) / 0.76, (w - SIDE) / em(day));
      const mf = Math.max(20, Math.min(44, Math.floor((fs * em(day)) / ([...name].length * 1.05))));
      const term = a.jieqi.dayIndex === 1 ? a.jieqi.current : "";
      const lines = [
        `<span style="font-size:28px">${data.date.weekdayCn}</span>`,
        l.props.lunar
          ? `<span style="font-size:22px;color:${C.muted}">农历${a.lunar.month}${a.lunar.day}</span>`
          : "",
        term ? `<span style="font-size:22px;color:${C.muted};letter-spacing:.3em">${term}</span>` : "",
      ].filter(Boolean);
      const head = `<div style="font:${wt} ${mf}px ${font};letter-spacing:.28em;line-height:1;white-space:nowrap;padding-top:${Math.round(mf * 0.3)}px;margin-bottom:${Math.round(mf * 0.45)}px">${name}</div>`;
      const side = `<div style="font:26px/1.7 ${c.font(undefined, "note")};letter-spacing:.12em;white-space:nowrap;text-align:${end ? "left" : "right"};padding-top:${Math.round(mf * 1.75 + fs * 0.12)}px">${lines.join("<br>")}</div>`;
      return `<div style="display:flex;flex-direction:${end ? "row-reverse" : "row"};justify-content:space-between;align-items:flex-start;height:100%"><div style="display:flex;flex-direction:column;align-items:${end ? "flex-end" : "flex-start"}">${head}${figure(day, fs, font, wt, end)}</div>${side}</div>`;
    },
  },
  "yicut@1": {
    draw(l, c, p) {
      const [, , w, h] = l.box;
      const { theme: C, data } = c;
      const day = String(data.date.day);
      const note = c.font(undefined, "note");
      // Month and weekday on top, then the day; the line cuts through its middle.
      const TOP = 64;
      const f = Math.max(20, Math.floor(Math.min((h - TOP) / 0.74, w / em(day))));
      const base = TOP + Math.ceil(f * 0.74);
      const line = String(p.line ?? "");
      const lf = Math.max(20, Math.min(40, Math.floor(w / (([...line].length + 3) * 1.15))));
      const band = Math.round(lf * 1.7);
      const mid = Math.round(TOP + f * 0.74 * 0.56);
      // The drawing is only as wide as the numeral or the line, centred in the box (lint measures it).
      const sw = Math.ceil(Math.min(w, Math.max(f * em(day), ([...line].length + 2) * lf * 1.15)));
      const x0 = (w - sw) / 2;
      const id = `${c.uid}-${l.id}-cut`;
      // The cut is a hole in the numeral (a mask), so the background shows through it.
      const mask = `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${sw}" height="${base}"><rect width="${sw}" height="${base}" fill="#fff"/><rect y="${mid - band / 2}" width="${sw}" height="${band}" fill="#000"/></mask>`;
      const head = `<div style="position:absolute;left:0;right:0;top:0;width:fit-content;margin:auto;font:24px ${note};letter-spacing:.4em;color:${C.muted};white-space:nowrap">${data.date.monthCn}　${data.date.weekdayCn}</div>`;
      const body = `<text x="${sw / 2}" y="${base}" text-anchor="middle" font-family="${c.font(l.props.font, "day")}" font-size="${f}" font-weight="${weightOf(p, "regular")}" fill="currentColor" mask="url(#${id})">${day}</text><text x="${sw / 2}" y="${mid}" text-anchor="middle" dominant-baseline="central" font-family="${note}" font-size="${lf}" letter-spacing="${(lf * 0.15).toFixed(1)}" fill="currentColor"><tspan fill="${C.accent}">宜</tspan>　${esc(line)}</text>`;
      return `${head}<svg data-fig="${f}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sw} ${base}" width="${sw}" height="${base}" style="position:absolute;left:${x0}px;top:0;overflow:visible"><defs>${mask}</defs>${body}</svg>`;
    },
  },
} satisfies Record<DateStyleId, DateDrawer>;
