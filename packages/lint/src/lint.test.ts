import { describe, expect, it } from "vitest";
import { fingerprint, HERO, type LintInput, type LintLayer, lint, similarity } from "./index";

const layers: LintLayer[] = [
  { id: "mark", type: "mark", box: [72, 48, 400, 32], props: {} },
  { id: "date", type: "date", box: [72, 110, 470, 300], props: {} },
  { id: "head", type: "headline", box: [72, 820, 560, 200], props: { size: "fit" } },
  { id: "field", type: "field", box: [480, 1060, 340, 220], props: {} },
  { id: "q", type: "question", box: [72, 1360, 700, 50], props: {} },
];
const head: LintLayer["box"] = [72, 820, 540, 180];
const base: LintInput = {
  canvas: { w: 900, h: 1500 },
  layers,
  measured: {
    head: { box: head, fs: 44 },
    field: { box: [480, 1060, 340, 220], core: [520, 1100, 260, 120] },
  },
  contrast: { head: 9, q: 8 },
  coverage: { missingKinds: [], lostChars: [], uncoveredContributors: [] },
  hasSentences: true,
};
const rules = (i: LintInput) => lint(i).issues.map((x) => x.rule);
const withLayer = (id: string, patch: Partial<LintLayer>) =>
  layers.map((l) => (l.id === id ? { ...l, ...patch } : l));

describe("skeleton rules (L12–L21)", () => {
  it("counts elements, not furniture (L12)", () => {
    const extra = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `t${i}`,
        type: "text",
        box: [600 + i * 60, 520, 40, 40] as LintLayer["box"],
        props: { size: 28 },
      }));
    expect(rules({ ...base, layers: [...layers, ...extra(1)] })).not.toContain("L12");
    expect(rules({ ...base, layers: [...layers, ...extra(2)] })).toContain("L12");
  });

  it("keeps heroes apart (L13)", () => {
    const near = {
      ...base,
      measured: { ...base.measured, head: { box: [72, 460, 540, 180] as LintLayer["box"], fs: 44 } },
    };
    expect(rules(near)).toContain("L13");
    expect(rules(base)).not.toContain("L13");
  });

  it("keeps a margin on every side, except the mark (L14)", () => {
    expect(rules({ ...base, layers: withLayer("q", { box: [40, 1360, 700, 50] }) })).toContain("L14");
    expect(rules({ ...base, layers: withLayer("mark", { box: [36, 36, 400, 32] }) })).not.toContain("L14");
  });

  it("asks for three size levels far apart (L15)", () => {
    const sized = (q: number, extra?: number) => ({
      ...base,
      layers: [
        ...withLayer("q", { props: { size: q } }),
        ...(extra
          ? [{ id: "t", type: "text", box: [600, 520, 100, 40] as LintLayer["box"], props: { size: extra } }]
          : []),
      ],
    });
    expect(rules(sized(26))).not.toContain("L15");
    expect(rules(sized(32))).toContain("L15");
    // 44, 26 and 20 are three levels, but 26 and 20 sit too close.
    expect(rules(sized(26, 20))).toContain("L15");
  });

  it("allows one accent, two fonts (L16, L17)", () => {
    const acc = (...ids: string[]) => ({
      ...base,
      measured: {
        ...base.measured,
        ...Object.fromEntries(
          ids.map((id) => [id, { box: layers.find((l) => l.id === id)!.box, accent: true }]),
        ),
      },
    });
    expect(rules(acc("field"))).not.toContain("L16");
    expect(rules(acc("field", "q"))).toContain("L16");
    expect(rules({ ...base, fonts: ["songti@1", "kai@1"] })).not.toContain("L17");
    expect(rules({ ...base, fonts: ["songti@1", "kai@1", "hei@1"] })).toContain("L17");
  });

  it("draws shapes large and fields sparse (L18, L19)", () => {
    const shape = (w: number) => ({
      ...base,
      layers: withLayer("field", { box: [828 - w, 1060, w, 300], props: { arrangement: "circle@1" } }),
      measured: { ...base.measured, field: { box: [828 - w, 1060, w, 300] as LintLayer["box"] } },
    });
    expect(rules(shape(500))).not.toContain("L18");
    expect(rules(shape(495))).not.toContain("L18"); // exactly 55% of 900
    expect(rules(shape(400))).toContain("L18");
    // A cloud may be narrow.
    expect(
      rules({ ...base, layers: withLayer("field", { props: { arrangement: "cloud@1" } }) }),
    ).not.toContain("L18");
    const words = (n: number) => ({
      ...base,
      measured: { ...base.measured, field: { ...base.measured.field!, words: n } },
    });
    expect(rules(words(40))).not.toContain("L19");
    expect(rules(words(41))).toContain("L19");
  });

  it("shows one number besides the date (L20)", () => {
    const num = (...ids: string[]) => ({
      ...base,
      measured: {
        ...base.measured,
        ...Object.fromEntries(
          ids.map((id) => [
            id,
            { ...(base.measured[id] ?? { box: layers.find((l) => l.id === id)!.box }), digits: 1 },
          ]),
        ),
      },
    });
    expect(rules(num("head", "date", "mark", "field"))).not.toContain("L20");
    expect(rules(num("head", "q"))).toContain("L20");
  });

  it("changes the arrangement from the last edition (L21)", () => {
    const recent = (arrangement: string) => ({
      ...base,
      layers: withLayer("field", { props: { arrangement: "grid@1" } }),
      recent: [
        { name: "2026-11-25", fingerprint: "", arrangement: "grid@1" },
        { name: "2026-11-26", fingerprint: "", arrangement },
      ],
    });
    expect(rules(recent("cloud@1"))).not.toContain("L21");
    expect(rules(recent("grid@1"))).toContain("L21");
  });
});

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
    expect(rules({ ...base, layers: [...layers, ...many] })).toContain("L6");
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
    expect(rules({ ...base, layers: [...layers, ...pad] })).toContain("L6");
    const sized = (date: number, fs: number) => ({
      ...base,
      measured: { ...base.measured, date: { box: layers[1]!.box, fs: date }, head: { box: head, fs } },
    });
    expect(rules(sized(240, 64))).toEqual([]);
    expect(rules(sized(120, 40))).toEqual(["L9"]);
    expect(rules(sized(240, 160))).toContain("L9");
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
    expect(rules(loud).filter((r) => r === "L10" || r === "L11")).toEqual(["L10", "L11"]);
    // The same large field reduced to dots (few words) is a ground under the headline, not a hero.
    const ground = {
      ...loud,
      measured: { ...loud.measured, field: { ...loud.measured.field, words: HERO.fieldTop } },
    };
    expect(rules(ground).filter((r) => r === "L10" || r === "L11")).toEqual(["L10"]);
    const crowded = {
      ...base,
      layers: [
        ...layers,
        { id: "x", type: "shape", box: [570, 110, 290, 690] as LintLayer["box"], props: { kind: "rect" } },
        { id: "y", type: "shape", box: [640, 820, 220, 220] as LintLayer["box"], props: { kind: "rect" } },
      ],
      measured: { ...base.measured, head: { box: head, fs: 30 } },
    };
    expect(rules(crowded).filter((r) => r === "L10" || r === "L11")).toEqual(["L10"]);
    const two = {
      ...base,
      layers: [
        ...layers,
        { id: "ink", type: "ink", box: [568, 450, 260, 300] as LintLayer["box"], props: {} },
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
