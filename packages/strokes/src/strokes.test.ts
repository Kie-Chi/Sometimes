import { encodedStrokes, inkFile, STROKE_LIMITS } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import {
  checkLimits,
  decode,
  encode,
  glyphPath,
  inkMedoid,
  inkOpacity,
  normalize,
  outlinePath,
  type Stroke,
  sampleInk,
} from "./index";

const line = (x0: number, y0: number, x1: number, y1: number, n = 10, t0 = 0, p = 128): Stroke =>
  Array.from({ length: n }, (_, i) => ({
    x: x0 + ((x1 - x0) * i) / (n - 1),
    y: y0 + ((y1 - y0) * i) / (n - 1),
    t: t0 + i * 16,
    p,
  }));

describe("strokes@1", () => {
  it("round-trips integer points", () => {
    const strokes = [line(52, 40, 52, 222), line(52, 40, 206, 40, 8, 400, 200)];
    const enc = encode(strokes);
    expect(encodedStrokes.safeParse(enc).success).toBe(true);
    expect(enc[0]!.slice(0, 8)).toEqual([52, 40, 0, 128, 0, 20, 16, 0]);
    expect(decode(enc)).toEqual(
      strokes.map((s) => s.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), t: p.t, p: p.p }))),
    );
  });

  it("round-trips through JSON and an ink file", () => {
    const enc = encode([line(10.4, 20.6, 100, 120)]);
    const file = inkFile.parse({ char: "困", count: 1, items: [JSON.parse(JSON.stringify(enc))] });
    expect(encode(decode(file.items[0]!))).toEqual(enc);
  });

  it("checks input limits", () => {
    expect(checkLimits([line(0, 0, 10, 10)])).toEqual([]);
    expect(checkLimits([])).toContain("empty");
    const many = Array.from({ length: STROKE_LIMITS.strokes + 1 }, (_, i) => line(0, i, 10, i, 2));
    expect(checkLimits(many)[0]).toMatch(/^strokes/);
    expect(checkLimits([line(0, 0, 10, 10, 801)]).some((s) => s.startsWith("points"))).toBe(true);
    expect(
      checkLimits([line(0, 0, 10, 10, 2, 0), line(0, 0, 1, 1, 2, 31_000)]).some((s) =>
        s.startsWith("duration"),
      ),
    ).toBe(true);
  });
});

describe("normalize and outline", () => {
  it("fits a small glyph into the cell, centered", () => {
    const n = normalize([line(10, 10, 30, 50)]).flat();
    const xs = n.map((p) => p.x);
    const ys = n.map((p) => p.y);
    expect(Math.min(...ys)).toBeCloseTo(256 * 0.12);
    expect(Math.max(...ys)).toBeCloseTo(256 * 0.88);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(128);
  });

  it("produces a deterministic closed path", () => {
    const s = line(40, 40, 200, 200);
    const d = outlinePath(s);
    expect(d).toMatch(/^M[\d.,-]+ Q.*Z$/);
    expect(outlinePath(s)).toBe(d);
    expect(outlinePath(line(40, 40, 200, 200, 10, 0, 255))).not.toBe(d);
    expect(glyphPath([s, line(0, 0, 10, 10)]).split("M")).toHaveLength(3);
    expect(outlinePath([])).toBe("");
  });

  it("fades and samples overlays", () => {
    expect(inkOpacity(1)).toBe(0.6);
    expect(inkOpacity(37)).toBeCloseTo(0.07, 2);
    expect(inkOpacity(1000)).toBe(0.06);
  });

  it("picks the most typical copy as the medoid", () => {
    const row = (y: number): Stroke[] => [
      [
        { x: 20, y, t: 0, p: 128 },
        { x: 230, y, t: 50, p: 128 },
      ],
    ];
    expect(inkMedoid([row(10), row(120), row(128), row(136), row(250)])).toBe(2);
    expect(inkMedoid([row(10)])).toBe(0);
    expect(sampleInk([1, 2, 3], 60, (a) => [...a].reverse())).toEqual([1, 2, 3]);
    expect(sampleInk([1, 2, 3, 4], 2, (a) => [...a].reverse())).toEqual([4, 3]);
  });
});
