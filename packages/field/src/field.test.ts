import { createCanvas, Path2D } from "@napi-rs/canvas";
import { makeDataset } from "@sometimes/fixtures";
import { createRandom } from "@sometimes/seed";
import { SHAPE_MASKS } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { buildMask, canvasRasterizer, integral, layoutField } from "./index";

const raster = canvasRasterizer(createCanvas, Path2D, "PingFang SC, Songti SC, sans-serif");
const rnd = () => createRandom(1);
const at = (m: Uint8Array, gw: number, c: number, r: number) => m[r * gw + c];
const share = (m: Uint8Array) => m.reduce((s, x) => s + x, 0) / m.length;

describe("masks", () => {
  it.each(SHAPE_MASKS)("draws registered shape %s", (mask) => {
    const s = share(buildMask({ mask }, 60, 90, rnd()));
    expect(s).toBeGreaterThan(0.3);
    expect(s).toBeLessThanOrEqual(1);
  });

  it("rejects an unregistered shape", () => {
    expect(() => buildMask({ mask: "hexagon" }, 8, 8, rnd())).toThrow(/unknown field mask/);
  });

  it("evaluates geometric masks", () => {
    const circle = buildMask({ mask: "circle" }, 100, 100, rnd());
    expect(at(circle, 100, 50, 50)).toBe(1);
    expect(at(circle, 100, 2, 2)).toBe(0);
    expect(share(circle)).toBeCloseTo(Math.PI / 4, 1);
    const diamond = buildMask({ mask: "diamond" }, 100, 100, rnd());
    expect(share(diamond)).toBeCloseTo(0.5, 1);
    expect(at(diamond, 100, 95, 50)).toBe(1);
    expect(at(diamond, 100, 95, 10)).toBe(0);
    const arch = buildMask({ mask: "arch" }, 100, 200, rnd());
    expect(at(arch, 100, 2, 2)).toBe(0);
    expect(at(arch, 100, 2, 190)).toBe(1);
    expect(share(buildMask({ mask: "rect" }, 10, 10, rnd()))).toBe(1);
  });

  it("makes seeded irregular blobs", () => {
    const a = buildMask({ mask: "blob", irregularity: 0.8 }, 80, 80, createRandom(1));
    expect(buildMask({ mask: "blob", irregularity: 0.8 }, 80, 80, createRandom(1))).toEqual(a);
    expect(buildMask({ mask: "blob", irregularity: 0.8 }, 80, 80, createRandom(2))).not.toEqual(a);
    expect(at(a, 80, 40, 40)).toBe(1);
    expect(at(a, 80, 0, 0)).toBe(0);
  });

  it("rasterizes glyph and path masks", () => {
    const g = buildMask({ mask: "glyph:月" }, 64, 64, rnd(), raster);
    expect(share(g)).toBeGreaterThan(0.08);
    expect(share(g)).toBeLessThan(0.7);
    const tri = buildMask({ mask: "path", path: "M0 1 L0.5 0 L1 1 Z" }, 100, 100, rnd(), raster);
    expect(share(tri)).toBeCloseTo(0.5, 1);
    expect(at(tri, 100, 50, 95)).toBe(1);
    expect(at(tri, 100, 5, 5)).toBe(0);
    expect(() => buildMask({ mask: "glyph:月" }, 8, 8, rnd())).toThrow(/rasterizer/);
  });

  it("counts cells with a summed-area table", () => {
    const m = buildMask({ mask: "rect" }, 6, 4, rnd());
    const sum = integral(m, 6, 4);
    expect(sum(0, 0, 5, 3)).toBe(24);
    expect(sum(1, 1, 2, 2)).toBe(4);
  });
});

describe("layoutField", () => {
  const d300 = makeDataset(300);
  const opts = { w: 440, h: 760, seed: "public|2026-11-27|field" };

  it("is deterministic per seed", () => {
    const props = { variant: "mixed", mask: "blob", irregularity: 0.45, edge: "soft" } as const;
    const a = layoutField(d300.field, { ...opts, props });
    expect(layoutField(d300.field, { ...opts, props })).toEqual(a);
    expect(layoutField(d300.field, { ...opts, props, seed: "other" }).data).not.toEqual(a.data);
  });

  it("keeps hard-edged items inside the mask without overlaps", () => {
    const { data, placements } = layoutField(d300.field, {
      ...opts,
      props: { variant: "cloud", mask: "circle" },
    });
    const r = 220;
    for (const p of placements) {
      const [x, y, w, h] = p.bbox;
      for (const [px, py] of [
        [x, y],
        [x + w, y],
        [x, y + h],
        [x + w, y + h],
      ] as const)
        expect(Math.hypot(px - 220, py - 380)).toBeLessThanOrEqual(r + 6);
    }
    const boxes = [...new Map(placements.map((p) => [p.bbox.join(","), p.bbox])).values()];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i]!, boxes[j]!];
        const ow = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
        const oh = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
        expect(ow <= 0 || oh <= 0).toBe(true);
      }
    expect(data.items.every((i) => i.k === "word")).toBe(true);
  });

  it("places every word, glyph and sentence of a small edition", () => {
    const d = makeDataset(30);
    const res = layoutField(d.field, { ...opts, props: { variant: "mixed", mask: "ellipse" } });
    const srcs = new Set(res.placements.map((p) => p.src));
    for (const w of d.field.words) for (const s of w.srcs) expect(srcs).toContain(s);
    for (const g of d.field.glyphs) expect(srcs).toContain(g.src);
    for (const s of d.field.sentences) expect(srcs).toContain(s.src);
    expect(res.stats.uncovered).toEqual([]);
  });

  it("covers every contributor at 3000 fragments", () => {
    const d = makeDataset(3000);
    const t0 = performance.now();
    const res = layoutField(d.field, {
      w: 828,
      h: 760,
      seed: "s",
      props: { variant: "mixed", mask: "rect", density: 0.6 },
    });
    expect(performance.now() - t0).toBeLessThan(5000);
    expect(res.stats.uncovered).toEqual([]);
    expect(res.data.items.find((i) => i.k === "word" && i.t === "困")).toMatchObject({ ink: { char: "困" } });
  });

  it("dust shows a few words and a dot for every other fragment", () => {
    const d = makeDataset(3000);
    const res = layoutField(d.field, {
      w: 560,
      h: 560,
      seed: "s",
      props: { variant: "mixed", mask: "blob", dust: true, top: 12 },
    });
    const words = res.data.items.filter((i) => i.k === "word");
    expect(words.length).toBeLessThanOrEqual(13);
    expect(res.data.items.some((i) => i.k === "micro")).toBe(false);
    const dust = res.data.items.find((i) => i.k === "dust");
    expect(dust && dust.k === "dust" && dust.p.length === dust.src.length * 2).toBe(true);
    expect(res.stats.uncovered).toEqual([]);
    const srcs = new Set(res.placements.map((p) => p.src));
    for (const w of d.field.words) for (const s of w.srcs) expect(srcs.has(s)).toBe(true);
    for (const s of d.field.sentences) expect(srcs.has(s.src)).toBe(true);
  });

  it("applies style props", () => {
    const res = layoutField(d300.field, {
      ...opts,
      props: {
        variant: "cloud",
        font: "kai",
        weight: "contrast",
        palette: "accent-top",
        angles: [0],
        inkMode: "off",
      },
    });
    const words = res.data.items.filter((i) => i.k === "word");
    expect(words.every((w) => w.font === "kai" && w.rot === 0 && !w.ink)).toBe(true);
    expect(words.slice(0, 3).every((w) => w.weight === 900 && w.fill === "accent")).toBe(true);
    const scatter = layoutField(d300.field, { ...opts, props: { variant: "scatter" } });
    expect(scatter.data.items.every((i) => i.k === "glyph")).toBe(true);
    expect(scatter.data.items.some((i) => i.k === "glyph" && i.rot !== 0)).toBe(true);
  });

  it("supports ragged path masks and glyph masks", () => {
    const cat =
      "M0.14 0.36 L0.2 0.04 L0.4 0.24 Q0.5 0.2 0.6 0.24 L0.8 0.04 L0.86 0.36 Q0.99 0.62 0.84 0.84 Q0.5 1.04 0.16 0.84 Q0.01 0.62 0.14 0.36 Z";
    const a = layoutField(d300.field, {
      ...opts,
      raster,
      props: { mask: "path", path: cat, edge: "ragged" },
    });
    const b = layoutField(d300.field, { ...opts, raster, props: { variant: "cloud", mask: "glyph:月" } });
    expect(a.stats.placed).toBeGreaterThan(20);
    expect(b.stats.placed).toBeGreaterThan(10);
  });
});
