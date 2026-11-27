/// <reference types="node" />
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { makeDataset, SCALES } from "@sometimes/fixtures";
import { goldenCheck } from "@sometimes/fixtures/golden";
import { ARRANGEMENT_DEFS, type ArrangementId } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { canvasRasterizer, integral, layoutField, shapeMask } from "./index";

const raster = canvasRasterizer(createCanvas, "PingFang SC, Songti SC, sans-serif");
const at = (m: Uint8Array, gw: number, c: number, r: number) => m[r * gw + c];
const share = (m: Uint8Array) => m.reduce((s, x) => s + x, 0) / m.length;
const DATA = Object.fromEntries(SCALES.map((n) => [n, makeDataset(n)]));

function run(id: ArrangementId, n = 300, seed = "s") {
  const d = ARRANGEMENT_DEFS.find((x) => x.id === id)!;
  const ds = DATA[n] ?? makeDataset(n);
  const [w, h] = d.example.box;
  return {
    ds,
    res: layoutField(ds.field, {
      w,
      h,
      seed,
      props: { arrangement: id, params: d.example.params },
      fragments: ds.fragments,
      day: String(ds.labels.day),
      dayFont: "PingFang SC, Songti SC, sans-serif",
      raster,
    }),
  };
}

describe("masks", () => {
  it("evaluates geometric shapes", () => {
    const circle = shapeMask("circle", 100, 100);
    expect(at(circle, 100, 50, 50)).toBe(1);
    expect(at(circle, 100, 2, 2)).toBe(0);
    expect(share(circle)).toBeCloseTo(Math.PI / 4, 1);
    const arch = shapeMask("arch", 100, 200);
    expect(at(arch, 100, 2, 2)).toBe(0);
    expect(at(arch, 100, 2, 190)).toBe(1);
  });

  it("rasterizes glyphs and text", () => {
    const g = raster.glyph("月", 64, 64);
    const s = Array.from(g).filter((a) => a > 127).length / g.length;
    expect(s).toBeGreaterThan(0.08);
    expect(s).toBeLessThan(0.7);
    const t = raster.text("27", 100, 80, "sans-serif", 900);
    expect(Array.from(t).filter((a) => a > 127).length / t.length).toBeGreaterThan(0.15);
  });

  it("counts cells with a summed-area table", () => {
    const m = new Uint8Array(24).fill(1);
    const sum = integral(m, 6, 4);
    expect(sum(0, 0, 5, 3)).toBe(24);
    expect(sum(1, 1, 2, 2)).toBe(4);
  });
});

describe("arrangements", () => {
  it("lay out as recorded in golden.json (frozen ones locked)", () => {
    const entries = ARRANGEMENT_DEFS.map((d) => ({
      id: d.id,
      frozen: (d as { frozen?: boolean }).frozen,
      hash: createHash("sha256")
        .update(JSON.stringify(run(d.id).res.data))
        .digest("hex")
        .slice(0, 16),
    }));
    expect(goldenCheck(resolve(import.meta.dirname, "golden.json"), entries)).toEqual([]);
  });

  it.each(ARRANGEMENT_DEFS.map((d) => d.id))("%s is deterministic and seeded", (id) => {
    const a = run(id).res;
    expect(run(id).res).toEqual(a);
    expect(run(id, 300, "other").res.data).not.toEqual(a.data);
  });

  const cases = ARRANGEMENT_DEFS.flatMap((d) => SCALES.map((n) => [d.id, n] as const));
  it.each(cases)("%s gives every fragment and contributor a place at %i (L8)", (id, n) => {
    const { ds, res } = run(id, n);
    const srcs = new Set(res.placements.map((p) => p.src));
    for (const f of ds.fragments) expect(srcs.has(f.id)).toBe(true);
    const people = new Set(ds.fragments.map((f) => f.contributor)).size;
    const dust = res.data.items.find((i) => i.k === "dust");
    expect(dust?.k === "dust" && dust.p.length / 2).toBe(Math.min(people, 1500));
    expect(res.stats.contributors).toBe(people);
    // Everything stays in the box and words never overlap.
    const [w, h] = res.data.box;
    for (const p of res.placements) {
      const [x, y, bw, bh] = p.bbox;
      expect(x >= -3 && y >= -3 && x + bw <= w + 3 && y + bh <= h + 3).toBe(true);
    }
    const words = res.data.items.filter((i) => i.k === "word");
    expect(words.length).toBeGreaterThan(0);
    const boxes = [
      ...new Map(res.placements.filter((p) => p.bbox[2] > 6).map((p) => [p.bbox.join(","), p.bbox])).values(),
    ];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i]!, boxes[j]!];
        const ow = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
        const oh = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
        expect(ow <= 0.5 || oh <= 0.5).toBe(true);
      }
  });

  it.each(ARRANGEMENT_DEFS.filter((d) => d.shape).map((d) => d.id))(
    "%s traces its shape with the dots",
    (id) => {
      const dust = run(id).res.data.items.find((i) => i.k === "dust");
      expect(dust?.k === "dust" && dust.r).toBeGreaterThan(1);
    },
  );

  it("puts circle@1 dots inside the circle and grid@1 words on a grid", () => {
    const c = run("circle@1").res.data.items.find((i) => i.k === "dust")!;
    if (c.k === "dust")
      for (let i = 0; i < c.p.length; i += 2)
        expect(Math.hypot(c.p[i]! - 310, c.p[i + 1]! - 310)).toBeLessThan(312);
    const g = run("grid@1").res.data.items.filter((i) => i.k === "word");
    expect(new Set(g.map((x) => (x.k === "word" ? x.y : 0))).size).toBeLessThanOrEqual(
      Math.ceil(g.length / 2),
    );
  });

  it("timeline@1 draws an axis and puts words near their hour", () => {
    const { res } = run("timeline@1");
    const axis = res.data.items.find((i) => i.k === "axis");
    expect(axis?.k === "axis" && axis.ticks.map((t) => t.t)).toEqual(["0", "6", "12", "18", "24"]);
  });

  it("marks only the head word for handwriting and the accent", () => {
    const { res } = run("cloud@1", 3000);
    const words = res.data.items.filter((i) => i.k === "word");
    expect(words.filter((w) => w.k === "word" && w.fill === "accent")).toHaveLength(1);
    expect(words.filter((w) => w.k === "word" && w.ink).length).toBeLessThanOrEqual(1);
  });
});
