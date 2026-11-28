import {
  type DateStyleId,
  DEFAULT_DATE_STYLE,
  type FontRole,
  type SIZE_TOKENS,
  type Theme,
} from "@sometimes/spec";
import { decode, glyphPath, inkMedoid, normalize } from "@sometimes/strokes";
import { DATE_DRAWERS, type DateDrawer } from "./date-styles";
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

/** Today's submissions per hour (0–23) as thin bars, no axis or labels; columns run down when vertical. */
function hourBars(hours: number[], color: string, vertical: boolean) {
  const max = Math.max(1, ...hours);
  const [STEP, BAR, LEN] = [8, 3, 26];
  const bars = hours
    .map((n, i) => {
      const len = Math.max(BAR / 2, (n / max) * LEN).toFixed(1);
      return vertical
        ? `<rect x="${LEN - Number(len)}" y="${i * STEP}" width="${len}" height="${BAR}" rx="${BAR / 2}"/>`
        : `<rect x="${i * STEP}" y="${LEN - Number(len)}" width="${BAR}" height="${len}" rx="${BAR / 2}"/>`;
    })
    .join("");
  const [w, h] = vertical ? [LEN, hours.length * STEP] : [hours.length * STEP, LEN];
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;margin-block-start:14px" fill="${color}" fill-opacity=".75">${bars}</svg>`;
}

export const RENDERERS: Record<string, Renderer> = {
  mark(l, { theme: C, data, font }) {
    const SERIF = font(l.props.font, "note");
    const s = str(l.props, "style", "rule");
    const no = data.date.no;
    if (s === "corner")
      return `<div style="font:20px ${SERIF};letter-spacing:.3em;color:${C.muted};white-space:nowrap">有时　No.${no}</div>`;
    return `<div style="display:flex;justify-content:space-between;align-items:flex-end;height:100%;box-sizing:border-box;font:20px ${SERIF};letter-spacing:.3em;color:${C.muted};white-space:nowrap"><span>有时</span><span>No.${no}</span></div>`;
  },
  date(l, c) {
    const id = (l.props.style as DateStyleId | undefined) ?? DEFAULT_DATE_STYLE;
    const params = (l.props.params as Record<string, unknown> | undefined) ?? {};
    return (DATE_DRAWERS[id] as DateDrawer).draw(l, c, params);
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
    const credit = str(p, "credit", "count");
    const capStyle = `display:block;font:20px ${font(undefined, "note")};color:${C.muted};letter-spacing:.15em;white-space:nowrap;${v ? "margin-top:1.2em" : "margin-top:.6em"}`;
    const cap =
      credit === "count"
        ? `<span style="${capStyle}">集自 ${n} 位读者</span>`
        : credit === "hours"
          ? `<span style="${capStyle}">集自 ${data.stats.contributors} 位读者${hourBars(data.hours, C.muted, v)}</span>`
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
        // Radius and opacity vary by index only, so the same data always draws the same dots.
        // Dots that trace a shape (r set) are the content and count toward its bounds.
        for (let j = 0; j < it.src.length; j++) {
          const [x, y] = [it.p[2 * j]!, it.p[2 * j + 1]!];
          const r = it.r ? it.r * (0.8 + ((j * 37) % 9) / 20) : 1.3 + ((j * 37) % 13) / 10;
          const op = it.r ? 0.5 + ((j * 53) % 35) / 100 : 0.2 + ((j * 53) % 25) / 100;
          if (it.r) grow(x, y, r, r);
          body += `<circle data-src="${esc(it.src[j]!)}" cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="currentColor" opacity="${op.toFixed(2)}"/>`;
        }
      } else if (it.k === "axis") {
        const n = it.ticks.length;
        body += `<line x1="${it.x0}" y1="${it.y}" x2="${it.x1}" y2="${it.y}" stroke="${C.muted}" stroke-width="1.2"/>`;
        it.ticks.forEach((t, i) => {
          const anchor = i === 0 ? "start" : i === n - 1 ? "end" : "middle";
          body += `<line x1="${t.x}" y1="${it.y - 5}" x2="${t.x}" y2="${it.y}" stroke="${C.muted}"/><text x="${t.x}" y="${h - 6}" text-anchor="${anchor}" font-size="18" font-family="${font(undefined, "note")}" fill="${C.muted}">${esc(t.t)}</text>`;
        });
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
