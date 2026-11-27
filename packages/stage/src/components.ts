import type { FontRole, SIZE_TOKENS, Theme } from "@sometimes/spec";
import { decode, glyphPath, inkMedoid, normalize } from "@sometimes/strokes";
import type { StageData, StageLayer } from "./types";

export const esc = (s: unknown) =>
  String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export const rgba = (hex: string, a: number) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

const pathCache = new WeakMap<object, string>();
/** Outline path of encoded strokes in cell coordinates, cached per strokes array. */
export function strokesPath(strokes: number[][]): string {
  let d = pathCache.get(strokes);
  if (d === undefined) {
    d = glyphPath(decode(strokes));
    pathCache.set(strokes, d);
  }
  return d;
}

/** A glyph centered at (x, y) with side `size`. */
export function glyphSvg(
  strokes: number[][],
  x: number,
  y: number,
  size: number,
  o: { op?: number; fill?: string } = {},
) {
  const t = `translate(${(x - size / 2).toFixed(1)} ${(y - size / 2).toFixed(1)}) scale(${(size / 256).toFixed(4)})`;
  return `<path transform="${t}" d="${strokesPath(strokes)}" fill="${o.fill ?? "currentColor"}" opacity="${o.op ?? 0.9}"/>`;
}

const inkCache = new WeakMap<readonly number[][][], string>();

/**
 * Handwritten copies of one character, centered at (x, y): the most typical copy (medoid), scaled
 * to its own bounds. One clear copy stands for all of them (the caption gives the count).
 */
export function inkSvg(
  items: readonly number[][][],
  _count: number,
  x: number,
  y: number,
  size: number,
  o: { fill?: string } = {},
) {
  let main = inkCache.get(items);
  if (main === undefined) {
    const glyphs = items.map((s) => normalize(decode(s)));
    main = glyphPath(glyphs[inkMedoid(glyphs)] ?? []);
    inkCache.set(items, main);
  }
  const t = `translate(${(x - size / 2).toFixed(1)} ${(y - size / 2).toFixed(1)}) scale(${(size / 256).toFixed(4)})`;
  return `<g transform="${t}"><path d="${main}" fill="${o.fill ?? "currentColor"}" opacity=".88"/></g>`;
}

export interface Ctx {
  theme: Theme;
  data: StageData;
  uid: string;
  /** CSS font-family for a font id (a layer's font prop), or the role's default when absent. */
  font(font: unknown, role: FontRole): string;
}

type P = Record<string, unknown>;
const str = (p: P, k: string, d: string) => (typeof p[k] === "string" ? (p[k] as string) : d);
const FS = "font-size:var(--fs)";

const svg = (w: number, h: number, body: string, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="position:absolute;inset:0;overflow:visible">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;

type Renderer = (l: StageLayer, c: Ctx) => string;

export const RENDERERS: Record<string, Renderer> = {
  mark(l, { theme: C, data, font }) {
    const SERIF = font(l.props.font, "note");
    const s = str(l.props, "style", "rule");
    const no = data.date.no;
    if (s === "corner")
      return `<div style="font:20px ${SERIF};letter-spacing:.3em;color:${C.muted};white-space:nowrap">有时　No.${no}</div>`;
    return `<div style="display:flex;justify-content:space-between;align-items:flex-end;height:100%;box-sizing:border-box;font:20px ${SERIF};letter-spacing:.3em;color:${C.muted};white-space:nowrap"><span>有时</span><span>No.${no}</span></div>`;
  },
  date(l, { theme: C, data, font: fontOf }) {
    const p = l.props;
    const SERIF = fontOf(undefined, "note");
    const s = str(p, "style", "giant");
    const d = data.date;
    const a = data.almanac;
    const [, , w, h] = l.box;
    const vertical = s === "vertical";
    const cn = vertical || p.numerals === "cn";
    const day = cn ? d.dayCn : String(d.day);
    const end = p.align === "end";
    const center = s === "ring";
    // The solar term is only worth printing on the day it begins.
    const term = a.jieqi.dayIndex === 1 ? a.jieqi.current : "";
    const info = [
      `<b style="font-size:34px;font-weight:600">${d.monthCn}</b>`,
      d.weekdayCn,
      p.lunar
        ? `<span style="font-size:22px;color:${C.muted}">农历${a.lunar.month}${a.lunar.day}</span>`
        : "",
      term ? `<span style="font-size:22px;color:${C.accent};letter-spacing:.3em">${term}</span>` : "",
    ].filter(Boolean);
    const n = [...day].length;
    const em = cn ? 1 : 0.56;
    // SVG text on an explicit baseline, so the box is the figure itself and not the font's tall
    // line box (which would read as overflow under L2).
    const fig = (fs: number) => {
      const f = Math.max(20, Math.floor(fs));
      const font = `font-family='${fontOf(p.font, "day")}' font-size="${f}" font-weight="${cn ? 400 : 300}" fill="currentColor"`;
      if (vertical) {
        const H = Math.ceil(f * n);
        const chars = [...day]
          .map(
            (ch, i) =>
              `<text x="${f / 2}" y="${((i + 0.86) * f).toFixed(1)}" text-anchor="middle" ${font}>${esc(ch)}</text>`,
          )
          .join("");
        return `<svg data-fig="${f}" width="${f}" height="${H}" viewBox="0 0 ${f} ${H}" style="display:block;flex:none;overflow:visible">${chars}</svg>`;
      }
      const W = Math.ceil(f * n * em);
      const H = Math.ceil(f * (cn ? 0.92 : 0.74));
      return `<svg data-fig="${f}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;flex:none;overflow:visible"><text x="${end ? W : 0}" y="${cn ? (f * 0.8).toFixed(1) : H}" text-anchor="${end ? "end" : "start"}" letter-spacing="${cn ? 0 : -0.03 * f}" ${font}>${esc(day)}</text></svg>`;
    };
    const side = (extra: string) =>
      `<div style="font:26px/1.6 ${SERIF};letter-spacing:.12em;white-space:nowrap;text-align:${end ? "right" : center ? "center" : "left"};${extra}">${info.join("<br>")}</div>`;
    if (vertical) {
      const fs = Math.min(w - 82, (h * 0.97) / n);
      const col = `<div style="writing-mode:vertical-rl;font:24px/1.6 ${SERIF};letter-spacing:.2em;white-space:nowrap">${info.join("　")}</div>`;
      return `<div style="display:flex;flex-direction:${end ? "row-reverse" : "row"};gap:18px;height:100%">${fig(fs)}${col}</div>`;
    }
    if (s === "giant") {
      const fs = Math.min(h / 0.76, (w - 170) / (n * em));
      return `<div style="display:flex;flex-direction:${end ? "row-reverse" : "row"};align-items:flex-start;gap:22px;height:100%">${fig(fs)}${side("")}</div>`;
    }
    // stack / ring: the figure with its lines below, ring centred.
    const infoH = 60 + (info.length - 1) * 42;
    const fs = Math.min((h - infoH) / 0.78, w / (n * em));
    return `<div style="display:flex;flex-direction:column;align-items:${end ? "flex-end" : center ? "center" : "flex-start"};height:100%">${fig(fs)}${side("margin-top:14px")}</div>`;
  },
  almanac(l, { theme: C, data, font }) {
    const p = l.props;
    const SERIF = font(p.font, "note");
    const a = data.almanac;
    // The solar term only on its first day.
    const fields = Array.isArray(p.fields) ? (p.fields as string[]) : ["lunar", "jieqi"];
    const v = p.direction !== "h";
    const parts = [
      fields.includes("lunar") ? `农历${a.lunar.month}${a.lunar.day}` : "",
      fields.includes("ganzhi") ? `${a.lunar.yearGanzhi}${a.lunar.zodiac}年` : "",
      fields.includes("jieqi") && a.jieqi.dayIndex === 1
        ? `<span style="color:${C.accent}">${a.jieqi.current}</span>`
        : "",
    ].filter(Boolean);
    if (!v)
      return `<div style="font:20px/1.6 ${SERIF};color:${C.muted};letter-spacing:.1em;white-space:nowrap">${parts.join(" · ")}</div>`;
    return `<div style="writing-mode:vertical-rl;height:100%;box-sizing:border-box;font:20px/1.5 ${SERIF};letter-spacing:.16em;color:${C.muted}">${parts.join("　")}</div>`;
  },
  headline(l, { theme: C, data, font }) {
    const p = l.props;
    const pieces = data.headline ?? [];
    const n = pieces.length;
    const v = p.direction === "v";
    const f = font(p.font, "text");
    const lay = str(p, "layout", "stack");
    const cap =
      str(p, "credit", "count") === "count"
        ? `<span style="display:block;font:20px ${font(undefined, "note")};color:${C.muted};letter-spacing:.15em;white-space:nowrap;${v ? "margin-top:1.2em" : "margin-top:.6em"}">集自 ${n} 位读者</span>`
        : "";
    // The last two characters and the punctuation never break apart (no orphans).
    const piece = (x: { text: string; src: string }, i: number, extra: string) => {
      const cs = [...x.text];
      const tail = `<span style="white-space:nowrap">${esc(cs.splice(-2).join(""))}${i < n - 1 ? "，" : "。"}</span>`;
      return `<span data-src="${esc(x.src)}" style="${extra}">${esc(cs.join(""))}${tail}</span>`;
    };
    const body = pieces.map((x, i) => piece(x, i, lay === "stack" ? "display:block;" : "")).join("");
    return `<div style="${v ? "writing-mode:vertical-rl;height:100%;" : ""}${FS};font-family:${f};line-height:1.3;letter-spacing:.06em">${body}${cap}</div>`;
  },
  field(l, { theme: C, font }) {
    const [, , w, h] = l.box;
    const items = l.field?.items ?? [];
    let body = "";
    const fillOf = (f?: string) => (f === "accent" ? C.accent : f === "muted" ? C.muted : "currentColor");
    // Bounds of the words and glyphs (dots read as texture, not as content): lint
    // uses them to measure whitespace (L10) and how loud the field is (L11).
    let core = [
      Number.POSITIVE_INFINITY,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];
    const grow = (x: number, y: number, hw: number, hh: number) => {
      core = [
        Math.min(core[0]!, x - hw),
        Math.min(core[1]!, y - hh),
        Math.max(core[2]!, x + hw),
        Math.max(core[3]!, y + hh),
      ];
    };
    for (const it of items) {
      if (it.k === "dust") {
        // Radius and opacity vary by index only, so the same data always draws the same dust.
        for (let j = 0; j < it.src.length; j++) {
          const r = 1.3 + ((j * 37) % 13) / 10;
          const op = 0.2 + ((j * 53) % 25) / 100;
          body += `<circle data-src="${esc(it.src[j]!)}" cx="${it.p[2 * j]}" cy="${it.p[2 * j + 1]}" r="${r.toFixed(1)}" fill="currentColor" opacity="${op.toFixed(2)}"/>`;
        }
      } else if (it.k === "glyph") {
        if (typeof it.strokes === "string") continue;
        grow(it.x, it.y, it.size / 2, it.size / 2);
        body += `<g data-src="${esc(it.src.join(" "))}">${glyphSvg(it.strokes, it.x, it.y, it.size, { op: it.op })}</g>`;
      } else {
        // A word people also wrote by hand prints like the others, marked only by the accent color;
        // the handwriting itself belongs to the ink layer.
        const attr = `font-size="${it.size}" fill="${fillOf(it.ink ? "accent" : it.fill)}" opacity="${it.op}" font-family='${font(it.font, "text")}' font-weight="${it.weight ?? 400}" text-anchor="middle" dominant-baseline="central"`;
        const src = esc((it.src ?? []).join(" "));
        grow(it.x, it.y, [...it.t].length * it.size * 0.52, it.size * 0.54);
        body += `<text data-src="${src}" x="${it.x}" y="${it.y}" ${attr}>${esc(it.t)}</text>`;
      }
    }
    const tag = Number.isFinite(core[0])
      ? `<i data-core="${core.map((v, k) => Math.round(Math.max(0, Math.min(k % 2 ? h : w, v!)))).join(",")}" style="display:none"></i>`
      : "";
    return tag + svg(w, h, body);
  },
  ink(l, { theme: C, data, font }) {
    const p = l.props;
    const ch = str(p, "char", "");
    const ink = data.inks[ch];
    if (!ink) return "";
    const [, , w, h] = l.box;
    const capH = p.caption === false ? 0 : 60;
    const s = Math.min(w, h - capH);
    let body = "";
    if (p.layout === "grid") {
      const items = ink.items.slice(0, 9);
      const n = items.length;
      const cols = Math.ceil(Math.sqrt((n * w) / (h - capH)));
      const rows = Math.ceil(n / cols);
      const cs = Math.min(w / cols, (h - capH) / rows);
      items.forEach((st, i) => {
        body += glyphSvg(
          st,
          (w - cols * cs) / 2 + (i % cols) * cs + cs / 2,
          Math.floor(i / cols) * cs + cs / 2,
          cs * 0.92,
          { op: 0.85 },
        );
      });
    } else body = inkSvg(ink.items, ink.count, w / 2, s / 2, s);
    const caption = capH
      ? `<div style="position:absolute;left:0;right:0;bottom:0;text-align:center;font:24px ${font(undefined, "note")};letter-spacing:.15em;white-space:nowrap;color:${C.muted}"><b style="color:${C.accent}">${ink.people}</b> 人写了这个字</div>`
      : "";
    return `<div data-src="${esc(ink.srcs.join(" "))}" style="position:absolute;inset:0">${svg(w, h, body)}</div>${caption}`;
  },
  text(l, { theme: C, font: fontOf }) {
    const p = l.props;
    const role = str(p, "role", "note");
    const v = p.direction === "v";
    // yi / ji lead with their character in a quiet color.
    const badge =
      role !== "yi" && role !== "ji"
        ? ""
        : `<span style="color:${role === "ji" ? C.muted : C.accent};margin-${v ? "bottom" : "right"}:.35em">${role === "ji" ? "忌" : "宜"}</span>`;
    const font = fontOf(p.font, role === "note" ? "note" : "text");
    return `<div style="${FS};line-height:1.5;font-family:${font};${role === "note" ? `color:${C.muted};` : ""}${v ? "writing-mode:vertical-rl;height:100%;letter-spacing:.12em;" : ""}${v && badge ? "white-space:nowrap;" : ""}">${badge}${esc(p.text)}</div>`;
  },
  shape(l, { theme: C }) {
    const p = l.props;
    const role = (k: string, d: string) => (C as unknown as Record<string, string>)[str(p, k, d)] ?? "none";
    const col = role("stroke", "ink");
    const fill = p.fill ? role("fill", "ink") : "none";
    const [, , w, h] = l.box;
    const sw = typeof p.width === "number" ? p.width : 2;
    let s: string;
    if (p.kind === "circle")
      s = `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2 - sw}" ry="${h / 2 - sw}" fill="${fill}" stroke="${col}" stroke-width="${sw}"/>`;
    else if (p.kind === "rect")
      s = `<rect x="${sw / 2}" y="${sw / 2}" width="${w - sw}" height="${h - sw}" fill="${fill}" stroke="${col}" stroke-width="${sw}"/>`;
    else if (p.kind === "arc")
      s = `<path d="M${sw} ${h - sw} A${w / 2 - sw} ${h - sw * 2} 0 0 1 ${w - sw} ${h - sw}" fill="none" stroke="${col}" stroke-width="${sw}"/>`;
    else {
      const g = typeof p.gap === "number" ? p.gap : 24;
      s = "";
      for (let y = g / 2; y < h; y += g)
        for (let x = g / 2; x < w; x += g) s += `<circle cx="${x}" cy="${y}" r="${sw}" fill="${col}"/>`;
    }
    return svg(w, h, s);
  },
  custom(l) {
    return l.src ? `<img alt="" style="width:100%;height:100%;display:block" src="${esc(l.src)}">` : "";
  },
  question(l, { theme: C, font }) {
    const p = l.props;
    const SERIF = font(undefined, "note");
    const KAI = font(p.font, "text");
    // Keep the last three characters together so the question never ends on an orphan.
    const qt = [...String(p.text ?? "")];
    const q = `${esc(qt.slice(0, -3).join(""))}<span style="white-space:nowrap">${esc(qt.slice(-3).join(""))}</span>`;
    if (p.style === "vertical")
      return `<div style="writing-mode:vertical-rl;height:100%"><div style="font:20px ${SERIF};color:${C.muted};letter-spacing:.3em">明日一问</div><div style="${FS};line-height:1.4;font-family:${KAI};margin-right:6px">${q}</div></div>`;
    return `<div style="${FS};line-height:1.5;font-family:${KAI};color:${C.muted};letter-spacing:.06em">${q}</div>`;
  },
};

export const DEFAULT_SIZE: Record<string, keyof typeof SIZE_TOKENS> = {
  headline: "l",
  text: "s",
  question: "m",
  date: "m",
};
