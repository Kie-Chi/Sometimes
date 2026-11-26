import { describe, expect, it } from "vitest";
import { fingerprint, type LintInput, type LintLayer, lint, similarity } from "./index";

const layers: LintLayer[] = [
  { id: "mark", type: "mark", box: [36, 36, 828, 44], props: {} },
  { id: "date", type: "date", box: [36, 110, 470, 300], props: {} },
  { id: "head", type: "headline", box: [520, 450, 300, 600], props: { size: "fit" } },
  { id: "field", type: "field", box: [36, 450, 440, 760], props: {} },
  { id: "q", type: "question", box: [36, 1300, 828, 170], props: {} },
];
const base: LintInput = {
  canvas: { w: 900, h: 1500 },
  layers,
  measured: { head: { box: [520, 450, 280, 560], fs: 64 } },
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
    expect(rules({ ...base, measured: { head: { box: [520, 450, 330, 560] } } })).toEqual(["L2"]);
    expect(
      rules({ ...base, layers: [...layers, { id: "x", type: "text", box: [870, 10, 50, 30], props: {} }] }),
    ).toContain("L2");
    expect(
      rules({ ...base, layers: [...layers, { id: "x", type: "text", box: [100, 200, 100, 40], props: {} }] }),
    ).toContain("L3");
    expect(rules({ ...base, measured: { head: { box: [520, 450, 280, 560], fs: 14 } } })).toEqual(["L4"]);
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
        layers: [...layers, { id: "yi", type: "text", box: [100, 900, 300, 46], props: {} }],
      }),
    ).toEqual(["L5"]);
    const many = Array.from({ length: 4 }, (_, i) => ({
      id: `f${i}`,
      type: "field",
      box: [36, 1240, 20, 20] as [number, number, number, number],
      props: {},
    }));
    expect(rules({ ...base, layers: [...layers, ...many] })).toEqual(["L6"]);
    expect(rules({ ...base, recent: [{ name: "昨天", fingerprint: fingerprint(layers) }] })).toEqual(["L7"]);
    expect(
      rules({
        ...base,
        coverage: { missingKinds: ["micro"], lostChars: ["冷"], uncoveredContributors: ["a"] },
      }),
    ).toEqual(["L8", "L8", "L8"]);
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
