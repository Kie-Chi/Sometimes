import { createRandom, type Random } from "@sometimes/seed";
import type { EncodedStrokes, FieldData, FieldItem, FieldProps, FontFamily } from "@sometimes/spec";
import { fieldProps } from "@sometimes/spec";
import { createNoise2D } from "simplex-noise";
import { buildMask, integral, type Rasterizer } from "./mask";

export interface WordInput {
  text: string;
  count: number;
  /** Fragment ids that contributed this word. */
  srcs: string[];
  contributors: string[];
  /** Rare word worth highlighting (e.g. written by one person). */
  rare?: boolean;
  /** Number of handwritten copies when this single-character word also has an overlay. */
  ink?: number;
}
export interface GlyphInput {
  src: string;
  contributor: string;
  strokes: EncodedStrokes;
}
export interface SentenceInput {
  src: string;
  contributor: string;
  text: string;
}
export interface FieldInput {
  words: WordInput[];
  glyphs: GlyphInput[];
  sentences: SentenceInput[];
}

export type Measure = (text: string, size: number, font: FontFamily, weight: number) => number;

/** Width estimate: CJK and full-width characters are 1em, others about 0.55em. */
export const estimateWidth: Measure = (text, size) =>
  [...text].reduce((w, ch) => w + (/[\u2E80-\uFFEF]/.test(ch) ? 1 : 0.55) * size, 0);

export interface LayoutOptions {
  /** Layer box size in logical px. */
  w: number;
  h: number;
  props: FieldProps;
  seed: string;
  raster?: Rasterizer;
  measure?: Measure;
  /** Font size of micro sentences. */
  microSize?: number;
}

export interface Placement {
  src: string;
  /** Box in layer coordinates `[x, y, w, h]`. */
  bbox: [number, number, number, number];
}

export interface FieldResult {
  data: FieldData;
  placements: Placement[];
  stats: { candidates: number; placed: number; contributors: number; uncovered: string[] };
}

const PRESETS = {
  cloud: {
    content: ["words"],
    packing: "tight",
    angles: [0, 0, 0, 90],
    scale: "sqrt",
    maxSize: 0.24,
    inkMode: "overlay",
  },
  mixed: {
    content: ["words", "glyphs", "micro"],
    packing: "loose",
    angles: [0, 0, 0, 90],
    scale: "pow",
    maxSize: 0.2,
    inkMode: "overlay",
  },
  scatter: {
    content: ["glyphs"],
    packing: "loose",
    angles: [0],
    scale: "linear",
    maxSize: 0.2,
    inkMode: "off",
    tilt: 12,
  },
} as const;

type Parsed = ReturnType<typeof fieldProps.parse>;
type Resolved = Omit<Parsed, "content" | "packing" | "angles" | "scale" | "inkMode"> & {
  content: readonly ("words" | "glyphs" | "micro")[];
  packing: "tight" | "loose";
  angles: readonly number[];
  scale: "linear" | "sqrt" | "log" | "pow";
  inkMode: "overlay" | "off";
  maxSize: number;
};

const Q = 4; // occupancy cell size in px
/** Smallest word size: below this a field reads as noise. */
const MIN_SIZE = 14;
/** Words shown for their own sake; the rest only appear to give a contributor a place (L8). */
const MAX_WORDS = 40;
/** Dots in a dust field; beyond this, a dot stands for several fragments. */
const MAX_DOTS = 1500;

interface Candidate {
  kind: "word" | "glyph";
  size: number;
  rank: number;
  contributors: string[];
  word?: WordInput;
  glyph?: GlyphInput;
  /** Placed only to cover a contributor (smallest size, last). */
  coverage?: boolean;
}

/** Lay out a fragment field. Pure and deterministic for the same input, options and seed. */
export function layoutField(input: FieldInput, opts: LayoutOptions): FieldResult {
  const parsed = fieldProps.parse(opts.props);
  const preset = PRESETS[parsed.variant];
  const p = {
    ...preset,
    ...Object.fromEntries(Object.entries(parsed).filter(([, v]) => v !== undefined)),
  } as unknown as Resolved;
  const content = new Set(p.content);
  const { w, h } = opts;
  const measure = opts.measure ?? estimateWidth;
  const rnd = createRandom(opts.seed);
  const gw = Math.max(1, Math.ceil(w / Q));
  const gh = Math.max(1, Math.ceil(h / Q));
  const mask = buildMask(p, gw, gh, rnd.fork("mask"), opts.raster);
  const inMask = integral(mask, gw, gh);
  const occ = new Uint8Array(gw * gh);
  const gap = p.packing === "tight" ? 1 : 8;
  const edge = p.edge ?? "hard";

  // Centroid of the mask, used as the spiral origin and for soft edges.
  let cx = 0;
  let cy = 0;
  let cn = 0;
  for (let i = 0; i < mask.length; i++)
    if (mask[i]) {
      cx += (i % gw) + 0.5;
      cy += Math.floor(i / gw) + 0.5;
      cn++;
    }
  cx = cn ? (cx / cn) * Q : w / 2;
  cy = cn ? (cy / cn) * Q : h / 2;
  const maskAt = (x: number, y: number) => {
    const c = Math.floor(x / Q);
    const r = Math.floor(y / Q);
    return c >= 0 && r >= 0 && c < gw && r < gh && mask[r * gw + c] === 1;
  };
  const inCore = (x: number, y: number) => maskAt(cx + (x - cx) / 0.8, cy + (y - cy) / 0.8);

  const cellRect = (x: number, y: number, bw: number, bh: number) =>
    [Math.floor(x / Q), Math.floor(y / Q), Math.ceil((x + bw) / Q) - 1, Math.ceil((y + bh) / Q) - 1] as const;
  const fits = (x: number, y: number, bw: number, bh: number) => {
    if (x < 0 || y < 0 || x + bw > w || y + bh > h) return false;
    const [c0, r0, c1, r1] = cellRect(x, y, bw, bh);
    const total = (c1 - c0 + 1) * (r1 - r0 + 1);
    const inside = inMask(c0, r0, c1, r1);
    if (edge === "ragged") return inside * 2 >= total && maskAt(x + bw / 2, y + bh / 2);
    return inside === total;
  };
  const free = (x: number, y: number, bw: number, bh: number) => {
    const [c0, r0, c1, r1] = cellRect(x - gap, y - gap, bw + gap * 2, bh + gap * 2);
    for (let r = Math.max(0, r0); r <= Math.min(gh - 1, r1); r++)
      for (let c = Math.max(0, c0); c <= Math.min(gw - 1, c1); c++) if (occ[r * gw + c]) return false;
    return true;
  };
  const occupy = (x: number, y: number, bw: number, bh: number) => {
    const [c0, r0, c1, r1] = cellRect(x, y, bw, bh);
    for (let r = Math.max(0, r0); r <= Math.min(gh - 1, r1); r++)
      for (let c = Math.max(0, c0); c <= Math.min(gw - 1, c1); c++) occ[r * gw + c] = 1;
  };

  // ---- candidates ----
  const dust = p.dust === true;
  const words = content.has("words")
    ? [...input.words].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
    : [];
  const maxN = Math.max(1, ...words.map((x) => x.count));
  const base = Math.sqrt(w * h) * 0.75;
  const cap = Math.min(w, h) * 0.9;
  const curve = (n: number) => {
    const t = n / maxN;
    return p.scale === "linear"
      ? t
      : p.scale === "log"
        ? Math.log1p(n) / Math.log1p(maxN)
        : p.scale === "sqrt"
          ? Math.sqrt(t)
          : t ** 0.9;
  };
  const wordSize = (wd: WordInput) => {
    const ink = p.inkMode === "overlay" && wd.ink ? 1 : 0;
    if (p.sizeRange) {
      const lo = Math.max(MIN_SIZE, p.sizeRange[0]);
      return lo + (Math.max(lo, p.sizeRange[1]) - lo) * (ink || curve(wd.count));
    }
    return Math.min(
      cap,
      base * (ink ? Math.max(0.26, p.maxSize * 1.6) : 0.03 + (p.maxSize - 0.03) * curve(wd.count)),
    );
  };
  const density = p.density ?? 0.75;
  const pick = rnd.fork("density");
  const cands: Candidate[] = [];
  const dropped: Candidate[] = [];
  const maxWords = Math.min(MAX_WORDS, p.top ?? (dust ? 20 : MAX_WORDS));
  let rares = 0;
  words.forEach((wd, rank) => {
    const c: Candidate = { kind: "word", size: wordSize(wd), rank, contributors: wd.contributors, word: wd };
    const keep = dust
      ? rank < maxWords || (wd.rare && rares++ < 1)
      : rank < 5 || wd.rare || (pick() < density + 0.2 && cands.length < maxWords);
    (keep ? cands : dropped).push(c);
  });
  if (content.has("glyphs")) {
    const gr = rnd.fork("glyph-size");
    // With dust, a handful of handwritten glyphs stay visible; the rest become dots.
    for (const g of dust ? input.glyphs.slice(0, 6) : input.glyphs) {
      const k = parsed.variant === "scatter" ? gr.range(0.14, 0.19) : gr.range(0.075, 0.115);
      const size = p.sizeRange ? p.sizeRange[0] + (p.sizeRange[1] - p.sizeRange[0]) * 0.4 : base * k;
      cands.push({
        kind: "glyph",
        size: Math.min(cap, size * (p.glyphSize ?? 1)),
        rank: 0,
        contributors: [g.contributor],
        glyph: g,
      });
    }
  }
  // Scale sizes so the field is filled to a target share of the mask, whatever the number of
  // distinct fragments (an explicit sizeRange keeps its absolute sizes).
  if (!p.sizeRange && cands.length) {
    const area = (c: Candidate) =>
      c.word && !(p.inkMode === "overlay" && c.word.ink)
        ? measure(c.word.text, c.size, "serif", 400) * c.size * 1.08
        : c.size * c.size;
    const share = dust ? 0.2 : parsed.variant === "scatter" ? 0.22 : p.packing === "tight" ? 0.55 : 0.38;
    const target = share * cn * Q * Q;
    const k = Math.min(2.4, Math.max(0.6, Math.sqrt(target / cands.reduce((s, c) => s + area(c), 0))));
    for (const c of [...cands, ...dropped]) c.size = Math.min(cap, Math.max(MIN_SIZE, c.size * k));
  }
  cands.sort((a, b) => b.size - a.size);

  // ---- placement ----
  const items: FieldItem[] = [];
  const placements: Placement[] = [];
  const covered = new Set<string>();
  const fonts: FontFamily[] = ["serif", "kai", "sans"];
  const style = rnd.fork("style");
  const walk = rnd.fork("walk");

  const place = (cand: Candidate): boolean => {
    const wd = cand.word;
    const angle = wd && !(p.inkMode === "overlay" && wd.ink) && cand.rank > 0 ? style.pick(p.angles) : 0;
    const vertical = !!wd && angle === 90 && [...wd.text].length > 1;
    const font: FontFamily = p.font === "mixed" ? style.pick(fonts) : (p.font ?? "serif");
    const weight =
      p.weight === "bold"
        ? 700
        : p.weight === "contrast"
          ? cand.rank < 3
            ? 900
            : 300
          : wd && (wd.count >= maxN * 0.8 || (parsed.variant === "cloud" && cand.rank < 6))
            ? 700
            : 400;
    const rot = cand.kind === "glyph" && p.tilt ? style.range(-p.tilt, p.tilt) : vertical ? 0 : angle;
    const a0 = walk() * Math.PI * 2;
    let size = cand.coverage ? MIN_SIZE : cand.size;
    for (let attempt = 0; attempt < 4; attempt++, size = Math.max(MIN_SIZE, size * 0.75)) {
      let bw: number;
      let bh: number;
      if (wd && !(p.inkMode === "overlay" && wd.ink)) {
        const tw = measure(wd.text, size, font, weight);
        const th = size * 1.08;
        if (vertical) {
          bw = size * 1.04;
          bh = size * 1.04 * [...wd.text].length;
        } else {
          const rd = (Math.abs(rot) * Math.PI) / 180;
          bw = tw * Math.cos(rd) + th * Math.sin(rd);
          bh = tw * Math.sin(rd) + th * Math.cos(rd);
        }
      } else {
        bw = bh = size;
      }
      const tryAt = (x: number, y: number) => {
        if (!fits(x, y, bw, bh) || !free(x, y, bw, bh)) return false;
        occupy(x, y, bw, bh);
        const mx = x + bw / 2;
        const my = y + bh / 2;
        const fade = edge === "soft" && !inCore(mx, my) ? 0.45 : 1;
        const r1 = (n: number) => Math.round(n * 10) / 10;
        if (wd) {
          const rare = !!wd.rare;
          const top = cand.rank < 3;
          const palette = p.palette ?? "mono";
          const fill =
            rare || (palette === "accent-top" && top) ? "accent" : palette === "muted" ? "muted" : "ink";
          const op = rare ? 0.9 : palette === "mono" ? 0.25 + (0.55 * wd.count) / maxN : 0.85;
          const ink = p.inkMode === "overlay" && wd.ink ? { char: wd.text, count: wd.ink } : undefined;
          items.push({
            k: "word",
            t: wd.text,
            x: r1(mx),
            y: r1(my),
            size: r1(size),
            rot: r1(rot),
            op: r1(op * fade * 100) / 100,
            font,
            weight,
            fill,
            ...(vertical ? { vertical } : {}),
            ...(ink ? { ink } : {}),
            n: wd.count,
            src: wd.srcs,
          });
          for (const src of wd.srcs) placements.push({ src, bbox: [r1(x), r1(y), r1(bw), r1(bh)] });
        } else if (cand.glyph) {
          items.push({
            k: "glyph",
            x: r1(mx),
            y: r1(my),
            size: r1(size),
            rot: r1(rot),
            op: r1(0.82 * fade * 100) / 100,
            strokes: cand.glyph.strokes,
            src: [cand.glyph.src],
          });
          placements.push({ src: cand.glyph.src, bbox: [r1(x), r1(y), r1(bw), r1(bh)] });
        }
        for (const c of cand.contributors) covered.add(c);
        return true;
      };
      if (parsed.variant === "scatter") {
        for (let k = 0; k < 600; k++) if (tryAt(walk() * (w - bw), walk() * (h - bh))) return true;
      } else {
        const ratio = h / w;
        const maxR = Math.hypot(w, h);
        for (let t = 0; ; t += 0.17) {
          const rad = 1.5 * t;
          if (rad > maxR) break;
          const x = cx + rad * Math.cos(a0 + t) - bw / 2;
          const y = cy + rad * Math.sin(a0 + t) * ratio - bh / 2;
          if (tryAt(x, y)) return true;
        }
      }
    }
    return false;
  };

  let placed = 0;
  const done = new Set<Candidate>();
  const tryPlace = (c: Candidate, coverage = false) => {
    if (place(coverage ? { ...c, coverage } : c)) {
      done.add(c);
      placed++;
    }
  };
  const needed = (c: Candidate) => c.contributors.some((x) => !covered.has(x));
  // Order: the most frequent and rare words claim the center, then every contributor gets a place,
  // then the rest fill by size.
  for (const c of cands) if (c.rank < 5 || c.word?.rare) tryPlace(c);

  // ---- coverage: every contributor keeps at least one fragment when capacity allows ----
  // (with dust, dots cover everyone instead)
  if (!dust) {
    for (const c of cands) if (!done.has(c) && needed(c)) tryPlace(c);
    for (const c of dropped) if (needed(c)) tryPlace(c, true);
  }

  // ---- micro sentences along flow lines ----
  const microSize = opts.microSize ?? 14;
  if (content.has("micro") && !dust) {
    const noise = createNoise2D(rnd.fork("flow"));
    const flow = ((p.flow ?? 0) * Math.PI) / 180;
    const mr = rnd.fork("micro");
    // Sentences of otherwise absent contributors always go in; the rest are capped by area.
    const order = [...input.sentences].sort(
      (a, b) => Number(covered.has(a.contributor)) - Number(covered.has(b.contributor)),
    );
    let room = Math.max(3, Math.round((cn * Q * Q) / 30000));
    for (const s of order) {
      if (covered.has(s.contributor) && room <= 0) continue;
      const need = [...s.text].length * microSize * 1.05;
      let best: [number, number][] = [];
      for (let attempt = 0; attempt < 12 && pathLength(best) < need; attempt++) {
        let x = 0;
        let y = 0;
        for (let k = 0; k < 80; k++) {
          x = mr() * w;
          y = mr() * h;
          if (maskAt(x, y)) break;
        }
        const pts: [number, number][] = [[x, y]];
        for (let i = 0; i < 200 && pathLength(pts) < need; i++) {
          const a = noise(x * 0.004, y * 0.004) * Math.PI + flow;
          x += Math.cos(a) * 8;
          y += Math.sin(a) * 8;
          if (!maskAt(x, y)) break;
          pts.push([x, y]);
        }
        if (pathLength(pts) > pathLength(best)) best = pts;
      }
      if (best.length < 2) continue;
      const d = `M${best.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`).join(" L")}`;
      items.push({ k: "micro", d, t: s.text, src: [s.src] });
      const xs = best.map((q) => q[0]);
      const ys = best.map((q) => q[1]);
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      placements.push({
        src: s.src,
        bbox: [
          Math.round(x0),
          Math.round(y0),
          Math.round(Math.max(...xs) - x0),
          Math.round(Math.max(...ys) - y0),
        ],
      });
      covered.add(s.contributor);
      room--;
      placed++;
    }
  }

  for (const c of cands) if (!done.has(c)) tryPlace(c);

  // ---- dust: one faint dot per fragment not shown as text, denser toward the middle ----
  if (dust) {
    const shown = new Set(placements.map((q) => q.src));
    // Every fragment of the carried kinds is now either text or a dot, so every contributor is in.
    const rest = new Set<string>();
    if (content.has("words"))
      for (const wd of words) {
        for (const src of wd.srcs) if (!shown.has(src)) rest.add(src);
        for (const c of wd.contributors) covered.add(c);
      }
    if (content.has("glyphs"))
      for (const g of input.glyphs) {
        if (!shown.has(g.src)) rest.add(g.src);
        covered.add(g.contributor);
      }
    if (content.has("micro"))
      for (const s of input.sentences) {
        if (!shown.has(s.src)) rest.add(s.src);
        covered.add(s.contributor);
      }
    const uniq = [...rest];
    // Past MAX_DOTS, dots carry several fragments each (every fragment can still be found).
    const n = Math.min(MAX_DOTS, uniq.length);
    const groups: string[][] = Array.from({ length: n }, () => []);
    uniq.forEach((src, i) => {
      groups[i % n]!.push(src);
    });
    const dr = rnd.fork("dust");
    let maxD = 1;
    for (let i = 0; i < mask.length; i++)
      if (mask[i]) maxD = Math.max(maxD, Math.hypot((i % gw) * Q - cx, Math.floor(i / gw) * Q - cy));
    const pts: number[] = [];
    const srcs: string[] = [];
    for (const g of groups) {
      let x = 0;
      let y = 0;
      for (let k = 0; k < 60; k++) {
        x = dr() * w;
        y = dr() * h;
        if (!maskAt(x, y) || !free(x - 2, y - 2, 4, 4)) continue;
        if (dr() < 0.75 * (Math.hypot(x - cx, y - cy) / maxD) ** 2) continue;
        break;
      }
      const r1 = (v: number) => Math.round(v);
      pts.push(r1(x), r1(y));
      srcs.push(g.join(" "));
      for (const src of g) placements.push({ src, bbox: [r1(x) - 3, r1(y) - 3, 6, 6] });
    }
    if (pts.length) items.push({ k: "dust", p: pts, src: srcs });
    placed += pts.length;
  }

  const all = new Set<string>();
  if (content.has("words")) for (const wd of input.words) for (const c of wd.contributors) all.add(c);
  if (content.has("glyphs")) for (const g of input.glyphs) all.add(g.contributor);
  if (content.has("micro")) for (const s of input.sentences) all.add(s.contributor);
  const uncovered = [...all].filter((c) => !covered.has(c)).sort();

  const microFirst = [
    ...items.filter((i) => i.k === "micro" || i.k === "dust"),
    ...items.filter((i) => i.k !== "micro" && i.k !== "dust"),
  ];
  return {
    data: { box: [w, h], seed: opts.seed, items: microFirst },
    placements,
    stats: { candidates: cands.length + dropped.length, placed, contributors: all.size, uncovered },
  };
}

function pathLength(pts: [number, number][]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++)
    n += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  return n;
}

export type { Random };
