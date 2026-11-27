import type { SIZE_TOKENS, Theme } from "@sometimes/spec";
import { decode, glyphPath, inkMedoid, normalize } from "@sometimes/strokes";
import type { StageData, StageLayer } from "./types";

export const SERIF = "Source Han Serif SC, Noto Serif CJK SC, Songti SC, STSong, serif";
export const KAI = "LXGW WenKai, Kaiti SC, STKaiti, KaiTi, serif";
export const SANS = "PingFang SC, Hiragino Sans GB, Microsoft YaHei, sans-serif";
export const FONTS: Record<string, string> = { serif: SERIF, kai: KAI, sans: SANS };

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
  o: { rot?: number; op?: number; fill?: string } = {},
) {
  const t = `translate(${(x - size / 2).toFixed(1)} ${(y - size / 2).toFixed(1)})${o.rot ? ` rotate(${o.rot} ${size / 2} ${size / 2})` : ""} scale(${(size / 256).toFixed(4)})`;
  return `<path transform="${t}" d="${strokesPath(strokes)}" fill="${o.fill ?? "currentColor"}" opacity="${o.op ?? 0.9}"/>`;
}

/** Copies drawn behind the main stroke of an overlay. */
export const INK_GHOSTS = 6;

const inkCache = new WeakMap<readonly number[][][], { main: string; ghosts: string[] }>();

/**
 * Handwritten copies of one character, centered at (x, y): the most typical copy (medoid) drawn
 * crisp, a few others aligned behind it, faint and blurred. Every copy is scaled to its own bounds
 * first, so the strokes roughly coincide instead of smearing into a blot.
 */
export function inkSvg(
  items: readonly number[][][],
  _count: number,
  x: number,
  y: number,
  size: number,
  o: { fill?: string } = {},
) {
  let paths = inkCache.get(items);
  if (!paths) {
    const glyphs = items.map((s) => normalize(decode(s)));
    const k = inkMedoid(glyphs);
    paths = {
      main: glyphPath(glyphs[k] ?? []),
      ghosts: glyphs
        .filter((_, i) => i !== k)
        .slice(0, INK_GHOSTS)
        .map((g) => glyphPath(g)),
    };
    inkCache.set(items, paths);
  }
  const fill = o.fill ?? "currentColor";
  const t = `translate(${(x - size / 2).toFixed(1)} ${(y - size / 2).toFixed(1)}) scale(${(size / 256).toFixed(4)})`;
  // The blur is in cell units (inside the scale), so it keeps its look at any size.
  const ghosts = paths.ghosts.length
    ? `<filter id="sm-ink-blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.6"/></filter><g filter="url(#sm-ink-blur)" fill="${fill}" opacity=".16">${paths.ghosts.map((d) => `<path d="${d}"/>`).join("")}</g>`
    : "";
  return `<g transform="${t}">${ghosts}<path d="${paths.main}" fill="${fill}" opacity=".88"/></g>`;
}

export interface Ctx {
  theme: Theme;
  data: StageData;
  uid: string;
}

type P = Record<string, unknown>;
const str = (p: P, k: string, d: string) => (typeof p[k] === "string" ? (p[k] as string) : d);
const FS = "font-size:var(--fs)";

const svg = (w: number, h: number, body: string, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="position:absolute;inset:0;overflow:visible">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;

type Renderer = (l: StageLayer, c: Ctx) => string;

export const RENDERERS: Record<string, Renderer> = {
  mark(l, { theme: C, data }) {
    const s = str(l.props, "style", "rule");
    const no = data.date.no;
    if (s === "seal")
      return `<div style="width:100%;height:100%;background:${C.accent};color:${C.paper};border-radius:8px;display:flex;align-items:center;justify-content:center;writing-mode:vertical-rl;font:700 ${Math.round(l.box[2] * 0.34)}px ${SERIF};letter-spacing:.1em">有时</div>`;
    if (s === "corner")
      return `<div style="font:20px ${SERIF};letter-spacing:.3em;color:${C.muted};white-space:nowrap">有时　No.${no}</div>`;
    if (s === "spine")
      return `<div style="height:100%;background:currentColor;display:flex;justify-content:center;padding-top:16px;box-sizing:border-box"><div style="writing-mode:vertical-rl;color:${C.paper};font:22px ${SERIF};letter-spacing:.4em">有时 · No.${no}</div></div>`;
    return `<div style="display:flex;justify-content:space-between;align-items:flex-end;height:100%;box-sizing:border-box;font:20px ${SERIF};letter-spacing:.3em;color:${C.muted};white-space:nowrap"><span>有时</span><span>No.${no}</span></div>`;
  },
  date(l, { theme: C, data }) {
    const p = l.props;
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
      const font = `font-family="${cn ? KAI : SERIF}" font-size="${f}" font-weight="${cn ? 400 : 300}" fill="currentColor"`;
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
  almanac(l, { theme: C, data }) {
    const p = l.props;
    const a = data.almanac;
    // "sun" is still accepted in old specs but no longer printed; the solar term only on its first day.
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
  headline(l, { theme: C, data }) {
    const p = l.props;
    const pieces = data.headline ?? [];
    const n = pieces.length;
    const v = p.direction === "v";
    const f = FONTS[str(p, "font", "kai")];
    const lay = str(p, "layout", "stack");
    const credit = str(p, "credit", "count");
    const dot =
      credit === "dots" ? `<sup style="color:${C.accent};font-size:.45em;margin:0 .1em">●</sup>` : "";
    const em = (i: number) =>
      (p.emphasis === "first" && i === 0) || (p.emphasis === "last" && i === n - 1)
        ? `color:${C.accent};`
        : "";
    const cap =
      credit === "count"
        ? `<span style="display:block;font:20px ${SERIF};color:${C.muted};letter-spacing:.15em;white-space:nowrap;${v ? "margin-top:1.2em" : "margin-top:.6em"}">集自 ${n} 位读者</span>`
        : "";
    // The last two characters, the punctuation and the credit dot never break apart (no orphans).
    const piece = (x: { text: string; src: string }, i: number, extra: string) => {
      const cs = [...x.text];
      const tail = `<span style="white-space:nowrap">${esc(cs.splice(-2).join(""))}${i < n - 1 ? "，" : "。"}${dot}</span>`;
      return `<span data-src="${esc(x.src)}" style="${em(i)}${extra}">${esc(cs.join(""))}${tail}</span>`;
    };
    if (lay === "scatter")
      return `<div style="position:relative;width:100%;height:100%;${FS};font-family:${f};line-height:1.3">${pieces
        .map((x, i) =>
          piece(
            x,
            i,
            `position:absolute;white-space:nowrap;${v ? `writing-mode:vertical-rl;right:${((i * 100) / n).toFixed(0)}%;top:${i * 14}%` : `left:${i * 14}%;top:${((i * 100) / (n + 0.6)).toFixed(0)}%`}`,
          ),
        )
        .join("")}</div>`;
    const body = pieces.map((x, i) => piece(x, i, lay === "stack" ? "display:block;" : "")).join("");
    return `<div style="${v ? "writing-mode:vertical-rl;height:100%;" : ""}${FS};font-family:${f};line-height:1.3;letter-spacing:.06em">${body}${cap}</div>`;
  },
  field(l, { theme: C, uid }) {
    const [, , w, h] = l.box;
    const items = l.field?.items ?? [];
    let defs = "";
    let body = "";
    const fillOf = (f?: string) => (f === "accent" ? C.accent : f === "muted" ? C.muted : "currentColor");
    // Bounds of the words and glyphs (dots and micro text read as texture, not as content): lint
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
    items.forEach((it, i) => {
      if (it.k === "dust") {
        // Radius and opacity vary by index only, so the same data always draws the same dust.
        for (let j = 0; j < it.src.length; j++) {
          const r = 1.3 + ((j * 37) % 13) / 10;
          const op = 0.2 + ((j * 53) % 25) / 100;
          body += `<circle data-src="${esc(it.src[j]!)}" cx="${it.p[2 * j]}" cy="${it.p[2 * j + 1]}" r="${r.toFixed(1)}" fill="currentColor" opacity="${op.toFixed(2)}"/>`;
        }
      } else if (it.k === "micro") {
        const id = `${uid}-${l.id}-m${i}`;
        defs += `<path id="${id}" d="${esc(it.d)}"/>`;
        body += `<text font-size="14" fill="${C.muted}" opacity=".5" font-family="${KAI}" data-src="${esc(it.src.join(" "))}"><textPath href="#${id}">${esc(it.t)}</textPath></text>`;
      } else if (it.k === "glyph") {
        if (typeof it.strokes === "string") return;
        grow(it.x, it.y, it.size / 2, it.size / 2);
        body += `<g data-src="${esc(it.src.join(" "))}">${glyphSvg(it.strokes, it.x, it.y, it.size, { rot: it.rot, op: it.op })}</g>`;
      } else {
        // A word people also wrote by hand prints like the others, marked only by the accent color;
        // the handwriting itself belongs to the ink layer.
        const attr = `font-size="${it.size}" fill="${fillOf(it.ink ? "accent" : it.fill)}" opacity="${it.op}" font-family="${FONTS[it.font ?? "serif"]}" font-weight="${it.weight ?? 400}" text-anchor="middle" dominant-baseline="central"`;
        const src = esc((it.src ?? []).join(" "));
        const chars = [...it.t];
        const len = chars.length * it.size * 0.52;
        if (it.vertical) grow(it.x, it.y, it.size * 0.52, len);
        else grow(it.x, it.y, len, it.size * 0.54);
        if (it.vertical) {
          const y0 = it.y - (it.size * 1.04 * chars.length) / 2;
          body += `<g data-src="${src}">${chars.map((ch, j) => `<text x="${it.x}" y="${(y0 + it.size * (j * 1.04 + 0.52)).toFixed(1)}" ${attr}>${esc(ch)}</text>`).join("")}</g>`;
        } else
          body += `<text data-src="${src}" x="${it.x}" y="${it.y}" ${attr}${it.rot ? ` transform="rotate(${it.rot} ${it.x} ${it.y})"` : ""}>${esc(it.t)}</text>`;
      }
    });
    const tag = Number.isFinite(core[0])
      ? `<i data-core="${core.map((v, k) => Math.round(Math.max(0, Math.min(k % 2 ? h : w, v!)))).join(",")}" style="display:none"></i>`
      : "";
    return tag + svg(w, h, body, defs);
  },
  ink(l, { theme: C, data }) {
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
    } else body = inkSvg(ink.items, ink.count, w / 2, s / 2, s); // "fan" is kept for old specs, drawn as overlay
    const caption = capH
      ? `<div style="position:absolute;left:0;right:0;bottom:0;text-align:center;font:24px ${SERIF};letter-spacing:.15em;white-space:nowrap;color:${C.muted}"><b style="color:${C.accent}">${ink.people}</b> 人写了这个字</div>`
      : "";
    return `<div data-src="${esc(ink.srcs.join(" "))}" style="position:absolute;inset:0">${svg(w, h, body)}</div>${caption}`;
  },
  text(l, { theme: C }) {
    const p = l.props;
    const role = str(p, "role", "note");
    const b = str(p, "badge", role === "yi" || role === "ji" ? "circle" : "none");
    const v = p.direction === "v";
    // Badges render as a plain character: no filled shapes on the page.
    const badge =
      b === "none" || (role !== "yi" && role !== "ji")
        ? ""
        : `<span style="color:${role === "ji" ? C.muted : C.accent};margin-${v ? "bottom" : "right"}:.35em">${role === "ji" ? "忌" : "宜"}</span>`;
    const font = FONTS[str(p, "font", role === "note" ? "serif" : "kai")];
    return `<div style="${FS};line-height:1.5;font-family:${font};${role === "note" ? `color:${C.muted};` : ""}${v ? "writing-mode:vertical-rl;height:100%;letter-spacing:.12em;" : ""}${v && badge ? "white-space:nowrap;" : ""}">${badge}${esc(p.text)}</div>`;
  },
  stat(l, { theme: C, data }) {
    const p = l.props;
    const which = str(p, "which", "fragments") as keyof StageData["stats"];
    const n = data.stats[which];
    const label = str(
      p,
      "label",
      { fragments: "片碎片", contributors: "位作者", sites: "个站点", glyphs: "个手写字" }[which],
    );
    let v = n.toLocaleString("en-US");
    if (p.style === "tally") {
      const k = Math.min(n, 60);
      v = `<span style="font-family:${KAI};font-weight:400;letter-spacing:.05em">${"正".repeat(Math.floor(k / 5))}${["", "一", "丅", "下", "止"][k % 5]}${n > 60 ? "…" : ""}</span>`;
    }
    return `<div style="${FS};font-weight:900;line-height:1.5;font-family:${SERIF}">${v}</div><div style="font:20px ${SERIF};color:${C.muted};letter-spacing:.2em">${p.style === "tally" ? `${n} ` : ""}${esc(label)}</div>`;
  },
  hours(l, { theme: C, data }) {
    const [, , w, h] = l.box;
    const hours = data.hours;
    const mx = Math.max(1, ...hours);
    const st = str(l.props, "style", "bars");
    const day = (i: number) => i >= 7 && i < 17;
    let s = "";
    if (st === "ring") {
      const cx = w / 2;
      const cy = (h - 30) / 2;
      const R0 = Math.min(w, h - 30) * 0.22;
      const R1 = Math.min(w, h - 30) * 0.48;
      hours.forEach((v, i) => {
        const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
        const r1 = R0 + ((R1 - R0) * v) / mx;
        s += `<line x1="${(cx + R0 * Math.cos(a)).toFixed(1)}" y1="${(cy + R0 * Math.sin(a)).toFixed(1)}" x2="${(cx + r1 * Math.cos(a)).toFixed(1)}" y2="${(cy + r1 * Math.sin(a)).toFixed(1)}" stroke="${day(i) ? C.accent : "currentColor"}" stroke-width="${(((Math.PI * 2 * R0) / 24) * 0.7).toFixed(1)}" stroke-linecap="round"/>`;
      });
    } else if (st === "line") {
      const pts = hours
        .map((v, i) => `${(i * (w / 23)).toFixed(1)},${(h - 34 - ((h - 44) * v) / mx).toFixed(1)}`)
        .join(" ");
      s = `<rect x="${(7 * w) / 23}" y="0" width="${(10 * w) / 23}" height="${h - 34}" fill="${C.accent}" opacity=".08"/><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="3"/>`;
    } else {
      const bw = w / 24;
      hours.forEach((v, i) => {
        const bh = ((h - 44) * v) / mx;
        s += `<rect x="${(i * bw + bw * 0.15).toFixed(1)}" y="${(h - 34 - bh).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${bh.toFixed(1)}" fill="${day(i) ? C.accent : "currentColor"}" opacity=".85"/>`;
      });
    }
    const mid = st === "ring" ? "每小时" : "";
    const ends = st === "ring" ? ["", ""] : ["0", "24"];
    return `${svg(w, h, s)}<div style="position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:${st === "ring" ? "center" : "space-between"};font:20px ${SERIF};color:${C.muted}"><span>${ends[0]}</span><span>${mid}</span><span>${ends[1]}</span></div>`;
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
    else if (p.kind === "dots") {
      const g = typeof p.gap === "number" ? p.gap : 24;
      s = "";
      for (let y = g / 2; y < h; y += g)
        for (let x = g / 2; x < w; x += g) s += `<circle cx="${x}" cy="${y}" r="${sw}" fill="${col}"/>`;
    } else
      s = `<line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="${col}" stroke-width="${sw}"${Array.isArray(p.dash) ? ` stroke-dasharray="${p.dash.join(" ")}"` : ""}/>`;
    return svg(w, h, s);
  },
  custom(l) {
    return l.src ? `<img alt="" style="width:100%;height:100%;display:block" src="${esc(l.src)}">` : "";
  },
  question(l, { theme: C, data }) {
    const p = l.props;
    const st = str(p, "style", "bar");
    // Keep the last three characters together so the question never ends on an orphan.
    const qt = [...String(p.text ?? "")];
    const q = `${esc(qt.slice(0, -3).join(""))}<span style="white-space:nowrap">${esc(qt.slice(-3).join(""))}</span>`;
    if (st === "foot")
      return `<div style="${FS};line-height:1.5;font-family:${KAI};color:${C.muted};letter-spacing:.06em">${q}</div>`;
    const lab = `<div style="font:20px ${SERIF};color:${C.muted};letter-spacing:.3em">明日一问</div>`;
    const s = data.stats;
    const stats =
      p.stats !== true || st === "vertical" || st === "stamp"
        ? ""
        : `<div style="font:20px ${SERIF};color:${C.muted};margin-top:8px">${s.fragments.toLocaleString("en-US")} 片碎片 · ${s.contributors} 位作者 · ${s.sites} 个站点</div>`;
    const body = `<div style="${FS};line-height:1.4;font-family:${KAI};margin-top:6px">${q}</div>`;
    // card and stamp are kept for old specs but drawn without frames.
    if (st === "vertical")
      return `<div style="writing-mode:vertical-rl;height:100%">${lab}<div style="${FS};line-height:1.4;font-family:${KAI};margin-right:6px">${q}</div></div>`;
    if (st === "stamp") return `<div style="color:${C.accent}">${lab}${body}</div>`;
    return `<div>${lab}${body}${stats}</div>`;
  },
};

export const DEFAULT_SIZE: Record<string, keyof typeof SIZE_TOKENS> = {
  headline: "l",
  text: "s",
  question: "m",
  stat: "l",
  date: "m",
};
