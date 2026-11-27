import { createRandom, type Random } from "@sometimes/seed";
import type {
  EncodedStrokes,
  FIELD_CONTENT,
  FIELD_VARIANTS,
  FieldData,
  FieldItem,
  FieldProps,
  FontId,
} from "@sometimes/spec";
import { DEFAULT_FONT, fieldProps } from "@sometimes/spec";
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

export type Measure = (text: string, size: number, font: FontId, weight: number) => number;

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

/** What each variant shows as text, how tightly it packs and how it sizes words. */
const VARIANTS: Record<
  (typeof FIELD_VARIANTS)[number],
  {
    content: readonly (typeof FIELD_CONTENT)[number][];
    /** Gap between items in px. */
    gap: number;
    /** Share of the mask the text fills. */
    share: number;
    scale: "linear" | "sqrt" | "log" | "pow";
    maxSize: number;
  }
> = {
  cloud: { content: ["words"], gap: 1, share: 0.55, scale: "sqrt", maxSize: 0.24 },
  mixed: { content: ["words", "glyphs"], gap: 8, share: 0.22, scale: "pow", maxSize: 0.2 },
};

const Q = 4; // occupancy cell size in px
/** Smallest word size: below this a field reads as noise. */
const MIN_SIZE = 14;
/** Words shown as text unless `top` says otherwise. */
const DEFAULT_TOP = 24;
/** Handwritten glyphs shown as handwriting; the rest are dots. */
const MAX_GLYPHS = 6;
/** Dots in a field; beyond this, a dot stands for several fragments. */
const MAX_DOTS = 1500;

interface Candidate {
  kind: "word" | "glyph";
  size: number;
  rank: number;
  word?: WordInput;
  glyph?: GlyphInput;
}

/**
 * Lay out a fragment field: the top words (and a few handwritten glyphs) as text, every other
 * fragment as a faint dot inside the mask, so every contributor has a place (L8). Pure and
 * deterministic for the same input, options and seed.
 */
export function layoutField(input: FieldInput, opts: LayoutOptions): FieldResult {
  const p = fieldProps.parse(opts.props);
  const v = VARIANTS[p.variant];
  const content = new Set(p.content ?? v.content);
  const scale = p.scale ?? v.scale;
  const overlay = (p.inkMode ?? "overlay") === "overlay";
  const font: FontId = p.font ?? DEFAULT_FONT.text;
  const { w, h } = opts;
  const measure = opts.measure ?? estimateWidth;
  const rnd = createRandom(opts.seed);
  const gw = Math.max(1, Math.ceil(w / Q));
  const gh = Math.max(1, Math.ceil(h / Q));
  const mask = buildMask(p, gw, gh, opts.raster);
  const inMask = integral(mask, gw, gh);
  const occ = new Uint8Array(gw * gh);

  // Centroid of the mask, the spiral origin.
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

  const cellRect = (x: number, y: number, bw: number, bh: number) =>
    [Math.floor(x / Q), Math.floor(y / Q), Math.ceil((x + bw) / Q) - 1, Math.ceil((y + bh) / Q) - 1] as const;
  const fits = (x: number, y: number, bw: number, bh: number) => {
    if (x < 0 || y < 0 || x + bw > w || y + bh > h) return false;
    const [c0, r0, c1, r1] = cellRect(x, y, bw, bh);
    return inMask(c0, r0, c1, r1) === (c1 - c0 + 1) * (r1 - r0 + 1);
  };
  const free = (x: number, y: number, bw: number, bh: number) => {
    const [c0, r0, c1, r1] = cellRect(x - v.gap, y - v.gap, bw + v.gap * 2, bh + v.gap * 2);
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
  const words = [...input.words].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
  const maxN = Math.max(1, ...words.map((x) => x.count));
  const base = Math.sqrt(w * h) * 0.75;
  const cap = Math.min(w, h) * 0.9;
  const curve = (n: number) => {
    const t = n / maxN;
    return scale === "linear"
      ? t
      : scale === "log"
        ? Math.log1p(n) / Math.log1p(maxN)
        : scale === "sqrt"
          ? Math.sqrt(t)
          : t ** 0.9;
  };
  const inked = (wd: WordInput) => overlay && !!wd.ink;
  const wordSize = (wd: WordInput) => {
    const ink = inked(wd) ? 1 : 0;
    if (p.sizeRange) {
      const lo = Math.max(MIN_SIZE, p.sizeRange[0]);
      return lo + (Math.max(lo, p.sizeRange[1]) - lo) * (ink || curve(wd.count));
    }
    return Math.min(
      cap,
      base * (ink ? Math.max(0.26, v.maxSize * 1.6) : 0.03 + (v.maxSize - 0.03) * curve(wd.count)),
    );
  };
  const cands: Candidate[] = [];
  const top = p.top ?? DEFAULT_TOP;
  let rares = 0;
  if (content.has("words"))
    words.forEach((wd, rank) => {
      if (rank < top || (wd.rare && rares++ < 1))
        cands.push({ kind: "word", size: wordSize(wd), rank, word: wd });
    });
  if (content.has("glyphs")) {
    const gr = rnd.fork("glyph-size");
    for (const g of input.glyphs.slice(0, MAX_GLYPHS)) {
      const size = p.sizeRange
        ? p.sizeRange[0] + (p.sizeRange[1] - p.sizeRange[0]) * 0.4
        : base * gr.range(0.075, 0.115);
      cands.push({ kind: "glyph", size: Math.min(cap, size * (p.glyphSize ?? 1)), rank: 0, glyph: g });
    }
  }
  // Scale sizes so the text fills a target share of the mask, whatever the number of distinct
  // fragments (an explicit sizeRange keeps its absolute sizes).
  if (!p.sizeRange && cands.length) {
    const area = (c: Candidate) =>
      c.word && !inked(c.word) ? measure(c.word.text, c.size, font, 400) * c.size * 1.08 : c.size * c.size;
    const target = v.share * cn * Q * Q;
    const k = Math.min(2.4, Math.max(0.6, Math.sqrt(target / cands.reduce((s, c) => s + area(c), 0))));
    for (const c of cands) c.size = Math.min(cap, Math.max(MIN_SIZE, c.size * k));
  }
  cands.sort((a, b) => b.size - a.size);

  // ---- placement ----
  const items: FieldItem[] = [];
  const placements: Placement[] = [];
  const covered = new Set<string>();
  const walk = rnd.fork("walk");
  const r1 = (n: number) => Math.round(n * 10) / 10;

  const place = (cand: Candidate): boolean => {
    const wd = cand.word;
    const weight = wd && (wd.count >= maxN * 0.8 || (p.variant === "cloud" && cand.rank < 6)) ? 700 : 400;
    const a0 = walk() * Math.PI * 2;
    let size = cand.size;
    for (let attempt = 0; attempt < 4; attempt++, size = Math.max(MIN_SIZE, size * 0.75)) {
      const text = wd && !inked(wd);
      const bw = text ? measure(wd.text, size, font, weight) : size;
      const bh = text ? size * 1.08 : size;
      const tryAt = (x: number, y: number) => {
        if (!fits(x, y, bw, bh) || !free(x, y, bw, bh)) return false;
        occupy(x, y, bw, bh);
        const mx = r1(x + bw / 2);
        const my = r1(y + bh / 2);
        const bbox: Placement["bbox"] = [r1(x), r1(y), r1(bw), r1(bh)];
        if (wd) {
          const rare = !!wd.rare;
          const palette = p.palette ?? "mono";
          const fill =
            rare || (palette === "accent-top" && cand.rank < 3)
              ? "accent"
              : palette === "muted"
                ? "muted"
                : "ink";
          const op = rare ? 0.9 : palette === "mono" ? 0.25 + (0.55 * wd.count) / maxN : 0.85;
          items.push({
            k: "word",
            t: wd.text,
            x: mx,
            y: my,
            size: r1(size),
            op: Math.round(op * 100) / 100,
            font,
            weight,
            fill,
            ...(inked(wd) ? { ink: { char: wd.text, count: wd.ink! } } : {}),
            n: wd.count,
            src: wd.srcs,
          });
          for (const src of wd.srcs) placements.push({ src, bbox });
          for (const c of wd.contributors) covered.add(c);
        } else if (cand.glyph) {
          items.push({
            k: "glyph",
            x: mx,
            y: my,
            size: r1(size),
            op: 0.82,
            strokes: cand.glyph.strokes,
            src: [cand.glyph.src],
          });
          placements.push({ src: cand.glyph.src, bbox });
          covered.add(cand.glyph.contributor);
        }
        return true;
      };
      const ratio = h / w;
      const maxR = Math.hypot(w, h);
      for (let t = 0; 1.5 * t <= maxR; t += 0.17) {
        const rad = 1.5 * t;
        if (tryAt(cx + rad * Math.cos(a0 + t) - bw / 2, cy + rad * Math.sin(a0 + t) * ratio - bh / 2))
          return true;
      }
    }
    return false;
  };

  // The most frequent and rare words claim the center, the rest fill by size.
  const done = new Set<Candidate>();
  for (const c of cands) if ((c.rank < 5 || c.word?.rare) && place(c)) done.add(c);
  for (const c of cands) if (!done.has(c) && place(c)) done.add(c);
  let placed = done.size;

  // ---- dots: one faint dot per fragment not shown as text, spread evenly inside the mask ----
  const shown = new Set(placements.map((q) => q.src));
  const all = new Set<string>();
  const rest: string[] = [];
  const add = (srcs: readonly string[], contributors: readonly string[]) => {
    for (const c of contributors) all.add(c);
    for (const src of srcs) if (!shown.has(src)) rest.push(src);
  };
  for (const wd of words) add(wd.srcs, wd.contributors);
  for (const g of input.glyphs) add([g.src], [g.contributor]);
  for (const s of input.sentences) add([s.src], [s.contributor]);
  const uniq = [...new Set(rest)];
  // Past MAX_DOTS, dots carry several fragments each (every fragment can still be found).
  const n = Math.min(MAX_DOTS, uniq.length);
  const groups: string[][] = Array.from({ length: n }, () => []);
  uniq.forEach((src, i) => {
    groups[i % n]!.push(src);
  });
  const dr = rnd.fork("dust");
  const pts: number[] = [];
  const srcs: string[] = [];
  for (const g of groups) {
    let x = cx;
    let y = cy;
    for (let k = 0; k < 60; k++) {
      const tx = dr() * w;
      const ty = dr() * h;
      if (!maskAt(tx, ty)) continue;
      [x, y] = [tx, ty];
      if (free(tx - 2, ty - 2, 4, 4)) break;
    }
    pts.push(Math.round(x), Math.round(y));
    srcs.push(g.join(" "));
    for (const src of g) placements.push({ src, bbox: [Math.round(x) - 3, Math.round(y) - 3, 6, 6] });
  }
  if (pts.length) items.unshift({ k: "dust", p: pts, src: srcs });
  // Every fragment is now text or a dot, so every contributor is on the page.
  for (const c of all) covered.add(c);
  placed += pts.length;

  const uncovered = [...all].filter((c) => !covered.has(c)).sort();
  return {
    data: { box: [w, h], seed: opts.seed, items },
    placements,
    stats: { candidates: cands.length + uniq.length, placed, contributors: all.size, uncovered },
  };
}

export type { Random };
