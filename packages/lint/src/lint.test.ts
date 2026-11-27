import { describe, expect, it } from "vitest";
import { fingerprint, type LintInput, type LintLayer, lint, similarity } from "./index";

const layers: LintLayer[] = [
  { id: "mark", type: "mark", box: [72, 48, 400, 32], props: {} },
  { id: "date", type: "date", box: [72, 110, 470, 300], props: {} },
  { id: "head", type: "headline", box: [72, 820, 560, 200], props: { size: "fit" } },
  { id: "field", type: "field", box: [520, 1060, 340, 220], props: {} },
  { id: "q", type: "question", box: [72, 1380, 700, 50], props: {} },
];
const head: LintLayer["box"] = [72, 820, 540, 180];
const base: LintInput = {
  canvas: { w: 900, h: 1500 },
  layers,
  measured: {
    head: { box: head, fs: 44 },
    field: { box: [520, 1060, 340, 220], core: [560, 1100, 260, 120] },
  },
  contrast: { head: 9, q: 8 },
  coverage: { missingKinds: [], lostChars: [], uncoveredContributors: [] },
  hasSentences: true,
};
const rules = (i: LintInput) => lint(i).issues.map((x) => x.rule);

describe("lint", () => {
  it("passes a clean composition", () => {
    const r = lint(base);
    expect(r.issues).toEqual([]);
    expect(r.checks.every((c) => c.pass)).toBe(true);
  });

  it("reports each rule", () => {
    expect(rules({ ...base, layers: layers.filter((l) => l.type !== "question") })).toEqual(["L1"]);
    expect(rules({ ...base, layers: layers.filter((l) => l.type !== "headline") })).toEqual(["L1"]);
    expect(rules({ ...base, measured: { ...base.measured, head: { box: [72, 820, 600, 180] } } })).toEqual([
      "L2",
    ]);
    expect(
      rules({ ...base, layers: [...layers, { id: "x", type: "text", box: [870, 10, 50, 30], props: {} }] }),
    ).toContain("L2");
    expect(
      rules({ ...base, layers: [...layers, { id: "x", type: "text", box: [100, 850, 100, 40], props: {} }] }),
    ).toContain("L3");
    expect(rules({ ...base, measured: { ...base.measured, head: { box: head, fs: 14 } } })).toEqual(["L4"]);
    expect(
      rules({
        ...base,
        layers: [...layers.slice(0, 2), { ...layers[2]!, props: { rotate: 14 } }, ...layers.slice(3)],
      }),
    ).toEqual(["L4"]);
    expect(rules({ ...base, contrast: { head: 3.1 } })).toEqual(["L5"]);
    expect(
      rules({
        ...base,
        layers: [...layers, { id: "yi", type: "text", box: [600, 1120, 200, 46], props: {} }],
      }),
    ).toEqual(["L5"]);
    const many = Array.from({ length: 4 }, (_, i) => ({
      id: `f${i}`,
      type: "field",
      box: [700 + i * 30, 1300, 20, 20] as [number, number, number, number],
      props: {},
    }));
    expect(rules({ ...base, layers: [...layers, ...many] })).toEqual(["L6"]);
    expect(rules({ ...base, recent: [{ name: "昨天", fingerprint: fingerprint(layers) }] })).toEqual(["L7"]);
    expect(
      rules({
        ...base,
        coverage: { missingKinds: ["sentences"], lostChars: ["冷"], uncoveredContributors: ["a"] },
      }),
    ).toEqual(["L8", "L8", "L8"]);
  });

  it("keeps pages sparse and the date in the lead (L6, L9)", () => {
    const pad = Array.from({ length: 5 }, (_, i) => ({
      id: `s${i}`,
      type: "shape",
      box: [800, 1300 + i * 30, 20, 20] as LintLayer["box"],
      props: { kind: "circle" },
    }));
    expect(rules({ ...base, layers: [...layers, ...pad] })).toEqual(["L6"]);
    const sized = (date: number, fs: number) => ({
      ...base,
      measured: { ...base.measured, date: { box: layers[1]!.box, fs: date }, head: { box: head, fs } },
    });
    expect(rules(sized(240, 64))).toEqual([]);
    expect(rules(sized(120, 40))).toEqual(["L9"]);
    expect(rules(sized(240, 160))).toEqual(["L9"]);
  });

  it("checks a shape-drawn date by its area (L9)", () => {
    const shaped = (style: string, box: LintLayer["box"], headFs = 64) => ({
      ...base,
      layers: layers.map((l) => (l.id === "date" ? { ...l, box, props: { style } } : l)),
      measured: { ...base.measured, date: { box }, head: { box: head, fs: headFs } },
    });
    expect(rules(shaped("dots@1", [72, 110, 470, 300]))).toEqual([]);
    expect(rules(shaped("postmark@1", [72, 110, 300, 300]))).toEqual(["L9"]);
    expect(rules(shaped("month@1", [72, 110, 470, 300], 170))).toEqual(["L9"]);
    // A figure style still needs its numeral size.
    expect(rules(shaped("numeral@1", [72, 110, 470, 300]))).toEqual([]);
  });

  it("asks for whitespace and a single hero (L10, L11)", () => {
    const loud = {
      ...base,
      measured: { ...base.measured, field: { box: [72, 440, 790, 360] as LintLayer["box"] } },
    };
    expect(rules(loud)).toEqual(["L10", "L11"]);
    const crowded = {
      ...base,
      layers: [
        ...layers,
        { id: "x", type: "shape", box: [570, 110, 290, 690] as LintLayer["box"], props: { kind: "rect" } },
        { id: "y", type: "shape", box: [640, 820, 220, 220] as LintLayer["box"], props: { kind: "rect" } },
      ],
      measured: { ...base.measured, head: { box: head, fs: 30 } },
    };
    expect(rules(crowded)).toEqual(["L10"]);
    const two = {
      ...base,
      layers: [
        ...layers,
        { id: "ink", type: "ink", box: [600, 450, 260, 300] as LintLayer["box"], props: {} },
      ],
    };
    expect(rules(two)).toEqual(["L11"]);
  });

  it("fingerprints layouts", () => {
    expect(fingerprint(layers)).toHaveLength(60);
    expect(similarity(layers, layers)).toBe(1);
    const moved = layers.map((l) =>
      l.type === "field" ? { ...l, box: [450, 450, 420, 760] as LintLayer["box"] } : l,
    );
    expect(similarity(layers, moved)).toBeLessThan(1);
  });
});
