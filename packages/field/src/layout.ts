import { createRandom, type Random } from "@sometimes/seed";
import {
  type ArrangementId,
  DEFAULT_FONT,
  type EncodedStrokes,
  type FieldData,
  type FieldItem,
  type FieldProps,
  type FontId,
  fieldProps,
} from "@sometimes/spec";
import { ARRANGERS } from "./arrangements";
import type { Rasterizer } from "./mask";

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
/** Who wrote a fragment and when (ISO time with +08:00). */
export interface FragmentRef {
  id: string;
  contributor: string;
  at: string;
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
  /** Every fragment of the edition: one dot per contributor. */
  fragments: readonly FragmentRef[];
  /** Today's day of month, for arrangements drawn from it. */
  day?: string;
  /** CSS font stack of the day numerals (rasterized outlines). */
  dayFont?: string;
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

/** Occupancy cell size in px. */
export const Q = 4;
/** Smallest word size: below this a field reads as noise. */
export const MIN_SIZE = 14;
/** Dots in a field; beyond this, a dot stands for several contributors. */
export const MAX_DOTS = 1500;
/** Opacity of the four grey levels, most frequent first. */
const LEVELS = [1, 0.78, 0.58, 0.4];

/** One contributor: their fragments and the local hour of their first one. */
export interface Person {
  srcs: string[];
  hour: number;
}

/** What a layout function gets: the data, the box, and shared placement helpers. */
export interface Kit {
  w: number;
  h: number;
  params: Record<string, unknown>;
  rnd: Random;
  /** Words by frequency, most first. */
  words: WordInput[];
  people: Person[];
  /** Local hour (0–24) of a fragment, if known. */
  hourOf(src: string): number | undefined;
  day: string;
  dayFont: string;
  raster: Rasterizer | undefined;
  gw: number;
  gh: number;
  /** Width of a word at a size. */
  width(wd: WordInput, size: number, rank: number): number;
  /** Is the px rect inside the box and free (with a gap)? */
  free(x: number, y: number, bw: number, bh: number, gap: number): boolean;
  /** Is the px rect inside the box and fully inside the mask? */
  inside(mask: Uint8Array, x: number, y: number, bw: number, bh: number): boolean;
  /** Place a word centered at (x, y); marks the cells taken. */
  word(wd: WordInput, rank: number, x: number, y: number, size: number): void;
  /** Spiral-pack words into a mask, sized to fill `share` of it; returns how many fit. */
  pack(mask: Uint8Array, top: number, share: number, gap: number): number;
  /** One dot per contributor spread evenly over the given cells (row-major cell indices). */
  dots(cells: number[], traced: boolean, at?: (p: Person, i: number) => [number, number] | undefined): void;
  axis(item: Extract<FieldItem, { k: "axis" }>): void;
  /** Free cells of a mask (not under a word, one cell of margin). */
  freeCells(mask: Uint8Array | null): number[];
}

export type Arranger = (k: Kit) => void;

const hourOfIso = (at: string) => +at.slice(11, 13) + +at.slice(14, 16) / 60;
const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Lay out a fragment field with its arrangement: the top words as text and one dot per
 * contributor, so everyone has a place (L8). Pure and deterministic for the same input, options
 * and seed.
 */
export function layoutField(input: FieldInput, opts: LayoutOptions): FieldResult {
  const p = fieldProps.parse(opts.props);
  const font: FontId = p.font ?? DEFAULT_FONT.text;
  const inkTop = p.ink ?? 1;
  const accent = p.accent ?? true;
  const { w, h } = opts;
  const measure = opts.measure ?? estimateWidth;
  const rnd = createRandom(opts.seed);
  const gw = Math.max(1, Math.ceil(w / Q));
  const gh = Math.max(1, Math.ceil(h / Q));
  const occ = new Uint8Array(gw * gh);
  const words = [...input.words].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
  const maxN = Math.max(1, ...words.map((x) => x.count));

  const hours = new Map(opts.fragments.map((f) => [f.id, hourOfIso(f.at)]));
  const byPerson = new Map<string, Person>();
  for (const f of opts.fragments) {
    const q = byPerson.get(f.contributor);
    if (q) q.srcs.push(f.id);
    else byPerson.set(f.contributor, { srcs: [f.id], hour: hours.get(f.id)! });
  }
  // Past MAX_DOTS, a dot carries several contributors (every fragment can still be found).
  const all = [...byPerson.values()];
  const n = Math.min(MAX_DOTS, all.length);
  const people: Person[] = Array.from({ length: n }, (_, i) => ({ srcs: [], hour: all[i]!.hour }));
  all.forEach((q, i) => {
    people[i % n]!.srcs.push(...q.srcs);
  });

  const items: FieldItem[] = [];
  const dust: FieldItem[] = [];
  const placements: Placement[] = [];
  let shown = 0;

  const cellRect = (x: number, y: number, bw: number, bh: number) =>
    [Math.floor(x / Q), Math.floor(y / Q), Math.ceil((x + bw) / Q) - 1, Math.ceil((y + bh) / Q) - 1] as const;
  const within = (x: number, y: number, bw: number, bh: number) =>
    x >= 0 && y >= 0 && x + bw <= w && y + bh <= h;
  const weightOf = (rank: number) => (rank === 0 ? 700 : 400);

  const kit: Kit = {
    w,
    h,
    params: p.params,
    rnd,
    words,
    people,
    hourOf: (src) => hours.get(src),
    day: opts.day ?? "1",
    dayFont: opts.dayFont ?? "serif",
    raster: opts.raster,
    gw,
    gh,
    width: (wd, size, rank) => measure(wd.text, size, font, weightOf(rank)),
    free(x, y, bw, bh, gap) {
      if (!within(x, y, bw, bh)) return false;
      const [c0, r0, c1, rEnd] = cellRect(x - gap, y - gap, bw + gap * 2, bh + gap * 2);
      for (let r = Math.max(0, r0); r <= Math.min(gh - 1, rEnd); r++)
        for (let c = Math.max(0, c0); c <= Math.min(gw - 1, c1); c++) if (occ[r * gw + c]) return false;
      return true;
    },
    inside(mask, x, y, bw, bh) {
      if (!within(x, y, bw, bh)) return false;
      const [c0, r0, c1, rEnd] = cellRect(x, y, bw, bh);
      for (let r = r0; r <= Math.min(gh - 1, rEnd); r++)
        for (let c = c0; c <= Math.min(gw - 1, c1); c++) if (!mask[r * gw + c]) return false;
      return true;
    },
    word(wd, rank, x, y, size) {
      const weight = weightOf(rank);
      const bw = measure(wd.text, size, font, weight);
      const bh = size * 1.08;
      const [c0, r0, c1, rEnd] = cellRect(x - bw / 2, y - bh / 2, bw, bh);
      for (let r = Math.max(0, r0); r <= Math.min(gh - 1, rEnd); r++)
        for (let c = Math.max(0, c0); c <= Math.min(gw - 1, c1); c++) occ[r * gw + c] = 1;
      const t = wd.count / maxN;
      const level = t >= 0.6 ? 0 : t >= 0.3 ? 1 : t >= 0.12 ? 2 : 3;
      items.push({
        k: "word",
        t: wd.text,
        x: r1(x),
        y: r1(y),
        size: r1(size),
        op: LEVELS[level]!,
        font,
        weight,
        fill: rank === 0 && accent ? "accent" : "ink",
        ...(accent && rank < inkTop && wd.ink ? { ink: { char: wd.text, count: wd.ink } } : {}),
        n: wd.count,
        src: wd.srcs,
      });
      const bbox: Placement["bbox"] = [r1(x - bw / 2), r1(y - bh / 2), r1(bw), r1(bh)];
      for (const src of wd.srcs) placements.push({ src, bbox });
      shown++;
    },
    pack(mask, top, share, gap) {
      let cx = 0;
      let cy = 0;
      let cn = 0;
      for (let i = 0; i < mask.length; i++)
        if (mask[i]) {
          cx += (i % gw) + 0.5;
          cy += Math.floor(i / gw) + 0.5;
          cn++;
        }
      if (!cn || !top) return 0;
      cx = (cx / cn) * Q;
      cy = (cy / cn) * Q;
      const cands = words
        .slice(0, top)
        .map((wd, rank) => ({ wd, rank, size: 0.03 + 0.21 * Math.sqrt(wd.count / maxN) }));
      // Scale sizes so the words fill a target share of the mask, whatever their number.
      const area = cands.reduce((s, c) => s + kit.width(c.wd, c.size, c.rank) * c.size * 1.08, 0);
      const k = Math.sqrt((share * cn * Q * Q) / area);
      const cap = Math.min(w, h) * 0.6;
      for (const c of cands) c.size = Math.min(cap, Math.max(MIN_SIZE, c.size * k));
      const walk = rnd.fork("walk");
      let placed = 0;
      for (const c of cands) {
        const a0 = walk() * Math.PI * 2;
        let size = c.size;
        found: for (let attempt = 0; attempt < 4; attempt++, size = Math.max(MIN_SIZE, size * 0.75)) {
          const bw = kit.width(c.wd, size, c.rank);
          const bh = size * 1.08;
          const maxR = Math.hypot(w, h);
          for (let t = 0; 1.5 * t <= maxR; t += 0.17) {
            const rad = 1.5 * t;
            const x = cx + rad * Math.cos(a0 + t) - bw / 2;
            const y = cy + rad * Math.sin(a0 + t) * (h / w) - bh / 2;
            if (kit.inside(mask, x, y, bw, bh) && kit.free(x, y, bw, bh, gap)) {
              kit.word(c.wd, c.rank, x + bw / 2, y + bh / 2, size);
              placed++;
              break found;
            }
          }
        }
      }
      return placed;
    },
    freeCells(mask) {
      const out: number[] = [];
      for (let r = 0; r < gh; r++)
        for (let c = 0; c < gw; c++) {
          const i = r * gw + c;
          if (mask && !mask[i]) continue;
          let busy = false;
          for (let dr = -1; dr <= 1 && !busy; dr++)
            for (let dc = -1; dc <= 1 && !busy; dc++) {
              const rr = r + dr;
              const cc = c + dc;
              if (rr >= 0 && cc >= 0 && rr < gh && cc < gw && occ[rr * gw + cc]) busy = true;
            }
          if (!busy) out.push(i);
        }
      return out;
    },
    dots(cells, traced, at) {
      if (!people.length) return;
      const dr = rnd.fork("dots");
      const pts: number[] = [];
      const stride = cells.length / people.length;
      people.forEach((q, i) => {
        let xy = at?.(q, i);
        if (!xy) {
          const cell = cells[Math.floor(i * stride + dr.range(0, stride))] ?? cells[0];
          xy =
            cell === undefined
              ? [w / 2, h / 2]
              : [
                  ((cell % gw) + dr.range(0.15, 0.85)) * Q,
                  (Math.floor(cell / gw) + dr.range(0.15, 0.85)) * Q,
                ];
        }
        pts.push(r1(xy[0]), r1(xy[1]));
        for (const src of q.srcs)
          placements.push({ src, bbox: [Math.round(xy[0]) - 3, Math.round(xy[1]) - 3, 6, 6] });
      });
      const r = traced
        ? Math.max(1.6, Math.min(9, 0.3 * Math.sqrt((cells.length * Q * Q) / people.length)))
        : undefined;
      dust.push({ k: "dust", p: pts, src: people.map((q) => q.srcs.join(" ")), ...(r ? { r: r1(r) } : {}) });
    },
    axis(item) {
      items.push(item);
    },
  };

  ARRANGERS[p.arrangement as ArrangementId](kit);

  return {
    data: { box: [w, h], seed: opts.seed, items: [...dust, ...items] },
    placements,
    stats: {
      candidates: words.length,
      placed: shown + people.length,
      contributors: byPerson.size,
      uncovered: [],
    },
  };
}

export type { Random };
