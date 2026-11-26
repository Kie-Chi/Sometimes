import type { SIZE_TOKENS, Theme } from "@sometimes/spec";
import { decode, glyphPath, inkOpacity } from "@sometimes/strokes";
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

/** Overlay of handwritten copies of one character, centered at (x, y). */
export function inkSvg(
  items: number[][][],
  count: number,
  x: number,
  y: number,
  size: number,
  o: { fan?: number; fill?: string } = {},
) {
  const op = inkOpacity(count);
  return items
    .map((s, i) => {
      const g = glyphSvg(s, x, y, size, { op, ...(o.fill ? { fill: o.fill } : {}) });
      return o.fan
        ? `<g transform="rotate(${((i - items.length / 2) * o.fan).toFixed(2)} ${x} ${y})">${g}</g>`
        : g;
    })
    .join("");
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
      return `<div style="font:20px ${SERIF};letter-spacing:.3em;color:${C.muted}">有时 · SOMETIMES　No.${no}</div>`;
    if (s === "spine")
      return `<div style="height:100%;background:currentColor;display:flex;justify-content:center;padding-top:16px;box-sizing:border-box"><div style="writing-mode:vertical-rl;color:${C.paper};font:22px ${SERIF};letter-spacing:.4em">有时 · SOMETIMES · No.${no}</div></div>`;
    return `<div style="display:flex;justify-content:space-between;align-items:flex-end;height:100%;box-sizing:border-box;border-bottom:2px solid currentColor;font:22px ${SERIF};letter-spacing:.2em;padding-bottom:6px"><b>有时 · SOMETIMES</b><span>公共刊</span><span>No.${no}</span></div>`;
  },
  date(l, { theme: C, data }) {
    const p = l.props;
    const s = str(p, "style", "giant");
    const d = data.date;
    const [, , w, h] = l.box;
    const cn = p.numerals === "cn";
    const day = cn ? d.dayCn : String(d.day);
    if (s === "stack")
      return `<div style="font:900 ${Math.round(Math.min(h * 0.45, w * 0.2))}px/1.5 ${SERIF};letter-spacing:-.02em">${d.month}<span style="color:${C.accent}">·</span>${d.day}</div><div style="font:26px ${SERIF};margin-top:8px;letter-spacing:.15em">${d.weekdayCn} · ${esc(data.almanac.jieqi.current)} · 第${d.dayCn.length > 1 ? "" : ""}${data.almanac.jieqi.dayIndex}日</div>`;
    if (s === "vertical")
      return `<div style="writing-mode:vertical-rl;${FS};font-family:${KAI};line-height:1.3;letter-spacing:.12em;height:100%">${d.fullCn}<span style="font-size:.6em;color:${C.accent};margin-top:.6em">${d.weekdayCn}</span></div>`;
    if (s === "ring") {
      const D = Math.min(w, h);
      return `<div style="width:${D}px;height:${D}px;box-sizing:border-box;border:3px solid currentColor;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;margin:auto"><div style="font:900 ${Math.round(D * (cn ? 0.3 : 0.42))}px/1.3 ${SERIF}">${day}</div><div style="font:${Math.max(20, Math.round(D * 0.075))}px/1.5 ${SERIF};letter-spacing:.15em">${d.monthCn} · <span style="color:${C.accent}">${d.weekdayCn}</span></div></div>`;
    }
    const big = Math.round(cn ? Math.min(h * 0.5, w * 0.3) : Math.min(h * 0.64, w * 0.4));
    return `<div style="display:flex;align-items:flex-end;gap:24px;height:100%"><div style="font:900 ${big}px/1.5 ${SERIF};letter-spacing:-.05em">${day}</div><div style="font:26px/1.55 ${SERIF};padding-bottom:8px">${d.monthCn} · ${d.monthEn}<br><b style="color:${C.accent}">${d.weekdayCn}</b> · ${d.weekdayEn}<br>${d.year}</div></div>`;
  },
  almanac(l, { theme: C, data }) {
    const p = l.props;
    const a = data.almanac;
    const t = (iso: string) => iso.slice(11, 16);
    const boxed =
      p.style === "boxed" ? "border:1.5px solid currentColor;padding:10px;box-sizing:border-box;" : "";
    const lunar = `农历${a.lunar.month}${a.lunar.day}`;
    const gz = `${a.lunar.yearGanzhi}${a.lunar.zodiac}年`;
    const jq = `${a.jieqi.current} · 第${a.jieqi.dayIndex}日`;
    if (p.direction === "h")
      return `<div style="${boxed}font:20px/1.6 ${SERIF};color:${C.muted};letter-spacing:.1em">${lunar} · ${gz} · <span style="color:${C.accent}">${jq}</span> · 日出 ${t(a.sun.rise)} · 日落 ${t(a.sun.set)}</div>`;
    return `<div style="${boxed}writing-mode:vertical-rl;height:100%;box-sizing:border-box;font:20px/1.5 ${SERIF};letter-spacing:.16em;${boxed ? "" : `border-left:1px solid ${rgba(C.muted, 0.35)};padding-top:12px`}"><div>${lunar}　${gz}　<span style="color:${C.accent};font-weight:700">${jq}</span></div><div style="color:${C.muted}">日出 ${t(a.sun.rise)}　日落 ${t(a.sun.set)}</div></div>`;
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
        ? `<span style="display:block;font:20px ${SERIF};color:${C.muted};letter-spacing:.15em;${v ? "margin-top:1.2em" : "margin-top:.6em"}">集自 ${n} 位读者的句子</span>`
        : "";
    const piece = (x: { text: string; src: string }, i: number, extra: string) =>
      `<span data-src="${esc(x.src)}" style="${em(i)}${extra}">${esc(x.text)}${i < n - 1 ? "，" : "。"}${dot}</span>`;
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
  field(l, { theme: C, data, uid }) {
    const [, , w, h] = l.box;
    const items = l.field?.items ?? [];
    let defs = "";
    let body = "";
    const fillOf = (f?: string) => (f === "accent" ? C.accent : f === "muted" ? C.muted : "currentColor");
    items.forEach((it, i) => {
      if (it.k === "micro") {
        const id = `${uid}-${l.id}-m${i}`;
        defs += `<path id="${id}" d="${esc(it.d)}"/>`;
        body += `<text font-size="11" fill="${C.muted}" opacity=".45" font-family="${KAI}" data-src="${esc(it.src.join(" "))}"><textPath href="#${id}">${esc(it.t)}</textPath></text>`;
      } else if (it.k === "glyph") {
        if (typeof it.strokes === "string") return;
        body += `<g data-src="${esc(it.src.join(" "))}">${glyphSvg(it.strokes, it.x, it.y, it.size, { rot: it.rot, op: it.op })}</g>`;
      } else if (it.ink && typeof it.ink === "object" && data.inks[it.ink.char]) {
        const ink = data.inks[it.ink.char]!;
        body += `<g data-src="${esc((it.src ?? []).join(" "))}">${inkSvg(ink.items, ink.count, it.x, it.y, it.size, { fill: fillOf(it.fill) })}</g>`;
      } else {
        const attr = `font-size="${it.size}" fill="${fillOf(it.fill)}" opacity="${it.op}" font-family="${FONTS[it.font ?? "serif"]}" font-weight="${it.weight ?? 400}" text-anchor="middle" dominant-baseline="central"`;
        const src = esc((it.src ?? []).join(" "));
        const chars = [...it.t];
        if (it.vertical) {
          const y0 = it.y - (it.size * 1.04 * chars.length) / 2;
          body += `<g data-src="${src}">${chars.map((ch, j) => `<text x="${it.x}" y="${(y0 + it.size * (j * 1.04 + 0.52)).toFixed(1)}" ${attr}>${esc(ch)}</text>`).join("")}</g>`;
        } else
          body += `<text data-src="${src}" x="${it.x}" y="${it.y}" ${attr}${it.rot ? ` transform="rotate(${it.rot} ${it.x} ${it.y})"` : ""}>${esc(it.t)}</text>`;
      }
    });
    return svg(w, h, body, defs);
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
      const n = ink.items.length;
      const cols = Math.ceil(Math.sqrt((n * w) / (h - capH)));
      const rows = Math.ceil(n / cols);
      const cs = Math.min(w / cols, (h - capH) / rows);
      ink.items.forEach((st, i) => {
        body += glyphSvg(
          st,
          (w - cols * cs) / 2 + (i % cols) * cs + cs / 2,
          Math.floor(i / cols) * cs + cs / 2,
          cs * 0.92,
          { op: 0.85 },
        );
      });
    } else body = inkSvg(ink.items, ink.count, w / 2, s / 2, s, p.layout === "fan" ? { fan: 1.4 } : {});
    const caption = capH
      ? `<div style="position:absolute;left:0;right:0;bottom:0;text-align:center;font:28px ${SERIF};letter-spacing:.2em">今天 <b style="color:${C.accent}">${ink.people}</b> 个人写了这个字</div>`
      : "";
    return `<div data-src="${esc(ink.srcs.join(" "))}" style="position:absolute;inset:0">${svg(w, h, body)}</div>${caption}`;
  },
  text(l, { theme: C }) {
    const p = l.props;
    const role = str(p, "role", "note");
    const b = str(p, "badge", role === "yi" || role === "ji" ? "circle" : "none");
    const v = p.direction === "v";
    const badge =
      b === "none"
        ? ""
        : `<span style="display:inline-block;width:1.5em;height:1.5em;line-height:1.5em;text-align:center;border-radius:${b === "circle" ? "50%" : "3px"};color:${C.paper};background:${role === "ji" ? C.ink : C.accent};font-size:.8em;margin-${v ? "bottom" : "right"}:.5em;vertical-align:.1em"><span style="color:${C.paper}">${role === "ji" ? "忌" : "宜"}</span></span>`;
    const font = FONTS[str(p, "font", role === "note" ? "serif" : "kai")];
    return `<div style="${FS};line-height:1.5;font-family:${font};${role === "note" ? `color:${C.muted};` : ""}${v ? "writing-mode:vertical-rl;height:100%;" : ""}">${badge}${esc(p.text)}</div>`;
  },
  stat(l, { theme: C, data }) {
    const p = l.props;
    const which = str(p, "which", "fragments") as keyof StageData["stats"];
    const n = data.stats[which];
    const label = str(
      p,
      "label",
      { fragments: "片碎片在这一页", contributors: "位作者", sites: "个站点", glyphs: "个手写字" }[which],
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
    const mid =
      st === "ring"
        ? "每小时的投稿"
        : w >= 300
          ? `日出 ${data.almanac.sun.rise.slice(11, 16)} — 日落 ${data.almanac.sun.set.slice(11, 16)}`
          : "12";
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
    const q = esc(p.text);
    const lab = `<div style="font:20px ${SERIF};color:${C.muted};letter-spacing:.3em">明日一问</div>`;
    const s = data.stats;
    const stats =
      p.stats === false || st === "vertical" || st === "stamp"
        ? ""
        : `<div style="font:20px ${SERIF};color:${C.muted};margin-top:8px">${s.fragments.toLocaleString("en-US")} 片碎片 · ${s.contributors} 位作者 · ${s.sites} 个站点</div>`;
    const body = `<div style="${FS};line-height:1.4;font-family:${KAI};margin-top:6px">${q}</div>`;
    if (st === "card")
      return `<div style="height:100%;box-sizing:border-box;border:2px solid currentColor;border-radius:4px;padding:14px 20px;background:${rgba(C.ink, 0.04)}">${lab}${body}${stats}</div>`;
    if (st === "vertical")
      return `<div style="writing-mode:vertical-rl;height:100%;border-right:2px solid currentColor;padding-right:10px">${lab}<div style="${FS};line-height:1.4;font-family:${KAI};margin-right:6px">${q}</div></div>`;
    if (st === "stamp")
      return `<div style="height:100%;box-sizing:border-box;border:3px double ${C.accent};color:${C.accent};padding:10px 18px;display:flex;flex-direction:column;justify-content:center"><div style="font:20px ${SERIF};letter-spacing:.3em">明日一问</div><div style="${FS};line-height:1.4;font-family:${KAI}">${q}</div></div>`;
    return `<div style="border-top:2px solid currentColor;padding-top:10px">${lab}${body}${stats}</div>`;
  },
};

export const DEFAULT_SIZE: Record<string, keyof typeof SIZE_TOKENS> = {
  headline: "l",
  text: "s",
  question: "m",
  stat: "l",
  date: "m",
};
