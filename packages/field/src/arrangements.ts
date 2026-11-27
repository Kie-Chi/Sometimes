import type { ArrangementId } from "@sometimes/spec";
import type { Arranger, Kit } from "./layout";
import { MIN_SIZE, Q } from "./layout";
import { type ShapeName, shapeMask } from "./mask";

const num = (k: Kit, key: string, d: number) =>
  typeof k.params[key] === "number" ? (k.params[key] as number) : d;

/** The hour most of a word's fragments were written in (the middle of it; noon if unknown). */
function peakHour(k: Kit, srcs: string[]) {
  const n = new Array<number>(24).fill(0);
  for (const src of srcs) {
    const h = k.hourOf(src);
    if (h !== undefined) n[Math.min(23, Math.floor(h))]!++;
  }
  const max = Math.max(...n);
  return max ? n.indexOf(max) + 0.5 : 12;
}

/** Dots trace a shape; a few head words sit inside it. */
const traced =
  (mask: (k: Kit) => Uint8Array, top: number): Arranger =>
  (k) => {
    const m = mask(k);
    k.pack(m, num(k, "top", top), 0.16, 6);
    k.dots(k.freeCells(m), true);
  };

const shape = (name: ShapeName) => traced((k) => shapeMask(name, k.gw, k.gh), 9);

/**
 * Layout function of every arrangement declared in @sometimes/spec's ARRANGEMENTS. A declared
 * arrangement without one here fails to compile.
 */
export const ARRANGERS: Record<ArrangementId, Arranger> = {
  "cloud@1": (k) => {
    const all = new Uint8Array(k.gw * k.gh).fill(1);
    k.pack(all, num(k, "top", 24), 0.5, 2);
    k.dots(k.freeCells(all), false);
  },

  "grid@1": (k) => {
    const n = Math.min(num(k, "top", 12), k.words.length);
    const cols = num(k, "cols", n <= 4 ? 2 : n <= 9 ? 3 : 4);
    const rows = Math.max(1, Math.ceil((n * 1.25) / cols));
    const band = Math.max(24, Math.min(60, k.h * 0.1));
    const cw = k.w / cols;
    const ch = (k.h - band) / rows;
    // Empty cells are whitespace: drop some at random, never the first (the head word's).
    const cells = Array.from({ length: cols * rows }, (_, i) => i);
    const empty = new Set(
      k.rnd
        .fork("grid")
        .shuffle(cells.slice(1))
        .slice(0, cols * rows - n),
    );
    const used = cells.filter((i) => !empty.has(i));
    const base = Math.min(ch * 0.42, (cw * 0.84) / 2);
    used.forEach((cell, rank) => {
      const wd = k.words[rank]!;
      const size = Math.max(MIN_SIZE, Math.min(base, (cw * 0.84) / [...wd.text].length));
      const bw = k.width(wd, size, rank);
      k.word(wd, rank, (cell % cols) * cw + cw * 0.08 + bw / 2, Math.floor(cell / cols) * ch + ch / 2, size);
    });
    const bandMask = new Uint8Array(k.gw * k.gh);
    bandMask.fill(1, Math.ceil((k.h - band + 8) / Q) * k.gw);
    k.dots(k.freeCells(bandMask), false);
  },

  "timeline@1": (k) => {
    const labelH = 28;
    const dotH = Math.max(30, Math.min(80, k.h * 0.12));
    const axisY = k.h - labelH - dotH;
    const x = (hour: number) => (Math.min(24, Math.max(0, hour)) / 24) * k.w;
    const top = k.words.slice(0, num(k, "top", 14));
    const maxN = Math.max(1, ...top.map((w) => w.count));
    const sizes = top.map((wd, rank) => {
      const s = (0.3 + 0.7 * Math.sqrt(wd.count / maxN)) * 30;
      return { wd, rank, s, area: k.width(wd, s, rank) * s };
    });
    const scale = Math.sqrt((0.3 * k.w * (axisY - 12)) / sizes.reduce((a, c) => a + c.area, 0));
    for (const { wd, rank, s } of sizes) {
      const at = x(peakHour(k, wd.srcs));
      let size = Math.min(axisY * 0.4, Math.max(MIN_SIZE, s * scale));
      placed: for (let attempt = 0; attempt < 4; attempt++, size = Math.max(MIN_SIZE, size * 0.75)) {
        const bw = k.width(wd, size, rank);
        const bh = size * 1.08;
        // Closest to the axis first, then sideways from the word's hour.
        for (let y = axisY - 10 - bh; y >= 0; y -= Q)
          for (let dx = 0; dx <= 60; dx += Q)
            for (const sx of dx ? [-1, 1] : [1]) {
              const cx = Math.min(k.w - bw / 2, Math.max(bw / 2, at + sx * dx));
              if (k.free(cx - bw / 2, y, bw, bh, 3)) {
                k.word(wd, rank, cx, y + bh / 2, size);
                break placed;
              }
            }
      }
    }
    k.axis({
      k: "axis",
      y: axisY,
      x0: 0,
      x1: k.w,
      ticks: [0, 6, 12, 18, 24].map((t) => ({ x: x(t), t: String(t) })),
    });
    const jr = k.rnd.fork("timeline");
    k.dots([], true, (q) => [Math.min(k.w - 2, Math.max(2, x(q.hour))), axisY + 8 + jr.range(0, dotH - 14)]);
  },

  "circle@1": shape("circle"),
  "arch@1": shape("arch"),

  "glyph@1": traced((k) => {
    if (!k.raster) throw new Error("glyph@1 needs a rasterizer");
    const ch = k.params.char as string | undefined;
    const a = ch ? k.raster.glyph(ch, k.gw, k.gh) : k.raster.text(k.day, k.gw, k.gh, k.dayFont, 900);
    const m = new Uint8Array(k.gw * k.gh);
    for (let i = 0; i < m.length; i++) m[i] = a[i]! > 127 ? 1 : 0;
    return m;
  }, 5),
};
