import { CELL, type EncodedStrokes, STROKE_LIMITS } from "@sometimes/spec";
import { getStroke } from "perfect-freehand";

/** One sampled point: position in cell px, time in ms since the first point, pressure 0–255. */
export interface Point {
  x: number;
  y: number;
  t: number;
  p: number;
}
export type Stroke = Point[];

/** Encode to `strokes@1`: first point absolute, the rest as integer deltas. */
export function encode(strokes: readonly Stroke[]): EncodedStrokes {
  return strokes.map((stroke) => {
    const out: number[] = [];
    let prev: [number, number, number, number] = [0, 0, 0, 0];
    for (const pt of stroke) {
      const cur: [number, number, number, number] = [
        Math.round(pt.x),
        Math.round(pt.y),
        Math.round(pt.t),
        Math.round(pt.p),
      ];
      out.push(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2], cur[3] - prev[3]);
      prev = cur;
    }
    return out;
  });
}

export function decode(encoded: EncodedStrokes): Stroke[] {
  return encoded.map((flat) => {
    const stroke: Stroke = [];
    let x = 0;
    let y = 0;
    let t = 0;
    let p = 0;
    for (let i = 0; i + 3 < flat.length; i += 4) {
      x += flat[i]!;
      y += flat[i + 1]!;
      t += flat[i + 2]!;
      p += flat[i + 3]!;
      stroke.push({ x, y, t, p });
    }
    return stroke;
  });
}

/** Problems with a handwriting cell against the input limits (01 §3.2); empty when valid. */
export function checkLimits(strokes: readonly Stroke[]): string[] {
  const issues: string[] = [];
  const points = strokes.reduce((n, s) => n + s.length, 0);
  const times = strokes.flat().map((p) => p.t);
  const duration = times.length ? Math.max(...times) - Math.min(...times) : 0;
  const bytes = JSON.stringify(encode(strokes)).length;
  if (strokes.length === 0 || points === 0) issues.push("empty");
  if (strokes.length > STROKE_LIMITS.strokes)
    issues.push(`strokes ${strokes.length} > ${STROKE_LIMITS.strokes}`);
  if (points > STROKE_LIMITS.points) issues.push(`points ${points} > ${STROKE_LIMITS.points}`);
  if (duration > STROKE_LIMITS.durationMs)
    issues.push(`duration ${duration}ms > ${STROKE_LIMITS.durationMs}ms`);
  if (bytes > STROKE_LIMITS.bytes) issues.push(`size ${bytes}B > ${STROKE_LIMITS.bytes}B`);
  return issues;
}

/** Scale and center a glyph into the cell so overlays line up regardless of how big it was written. */
export function normalize(strokes: readonly Stroke[], { size = CELL, margin = 0.12 } = {}): Stroke[] {
  const pts = strokes.flat();
  if (!pts.length) return [];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0, 1);
  const k = (size * (1 - 2 * margin)) / span;
  const ox = (size - (Math.max(...xs) - x0) * k) / 2;
  const oy = (size - (Math.max(...ys) - y0) * k) / 2;
  return strokes.map((s) => s.map((p) => ({ ...p, x: ox + (p.x - x0) * k, y: oy + (p.y - y0) * k })));
}

export interface OutlineOptions {
  /** Nominal stroke width in cell px. */
  size?: number;
  thinning?: number;
  smoothing?: number;
  streamline?: number;
}

const DEFAULT_PRESSURE = 128;
const avg = (a: number[], b: number[]) => [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2];
const f1 = (n: number) => Math.round(n * 10) / 10;

/** Smooth closed SVG path for one stroke outline (perfect-freehand polygon → quadratic curves). */
export function outlinePath(stroke: Stroke, opts: OutlineOptions = {}): string {
  if (!stroke.length) return "";
  const simulate = stroke.every((p) => p.p === DEFAULT_PRESSURE);
  const poly = getStroke(
    stroke.map((p) => [p.x, p.y, p.p / 255]),
    {
      size: opts.size ?? 14,
      thinning: opts.thinning ?? 0.6,
      smoothing: opts.smoothing ?? 0.5,
      streamline: opts.streamline ?? 0.4,
      simulatePressure: simulate,
      last: true,
    },
  );
  if (poly.length < 4) return "";
  const [a, b, c] = poly as unknown as [number[], number[], number[]];
  let d = `M${f1(a[0]!)},${f1(a[1]!)} Q${f1(b[0]!)},${f1(b[1]!)} ${f1(avg(b, c)[0]!)},${f1(avg(b, c)[1]!)} T`;
  for (let i = 2; i < poly.length - 1; i++) {
    const m = avg(poly[i]!, poly[i + 1]!);
    d += `${f1(m[0]!)},${f1(m[1]!)} `;
  }
  return `${d.trimEnd()}Z`;
}

/** All stroke outlines of a glyph as a single path, in cell coordinates (0–256). */
export function glyphPath(strokes: readonly Stroke[], opts: OutlineOptions = {}): string {
  return strokes
    .map((s) => outlinePath(s, opts))
    .filter(Boolean)
    .join(" ");
}

/** Per-copy opacity for an overlay of `count` handwritten copies: denser overlays fade each copy. */
export function inkOpacity(count: number): number {
  return Math.min(0.6, Math.max(0.06, 2.6 / Math.max(1, count)));
}

/** Evenly spaced points of a glyph, for comparing two copies. */
function samplePoints(strokes: readonly Stroke[], n = 32): [number, number][] {
  const pts = strokes.flat();
  if (!pts.length) return [];
  if (pts.length <= n) return pts.map((p) => [p.x, p.y]);
  return Array.from({ length: n }, (_, i) => {
    const p = pts[Math.floor((i * (pts.length - 1)) / (n - 1))]!;
    return [p.x, p.y];
  });
}

/** Symmetric mean nearest-point distance between two point sets. */
function chamfer(a: [number, number][], b: [number, number][]): number {
  const one = (u: [number, number][], v: [number, number][]) => {
    let s = 0;
    for (const [x, y] of u) {
      let m = Number.POSITIVE_INFINITY;
      for (const [x2, y2] of v) m = Math.min(m, (x - x2) ** 2 + (y - y2) ** 2);
      s += Math.sqrt(m);
    }
    return s / Math.max(1, u.length);
  };
  return one(a, b) + one(b, a);
}

/**
 * Index of the most typical copy (medoid) of normalized glyphs: the one closest to all others.
 * Pure and order-independent apart from ties (first wins), so rendering stays deterministic.
 */
export function inkMedoid(glyphs: readonly (readonly Stroke[])[]): number {
  const pts = glyphs.map((g) => samplePoints(g));
  let best = 0;
  let bestSum = Number.POSITIVE_INFINITY;
  for (let i = 0; i < pts.length; i++) {
    let sum = 0;
    for (let j = 0; j < pts.length && sum < bestSum; j++) if (i !== j) sum += chamfer(pts[i]!, pts[j]!);
    if (sum < bestSum) [best, bestSum] = [i, sum];
  }
  return best;
}

/** At most `max` copies for an overlay, chosen by the caller's seeded shuffle. */
export function sampleInk<T>(items: readonly T[], max: number, shuffle: (a: readonly T[]) => T[]): T[] {
  return items.length <= max ? [...items] : shuffle(items).slice(0, max);
}
