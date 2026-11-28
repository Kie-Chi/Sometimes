import { createCanvas } from "@napi-rs/canvas";
import { canvasRasterizer } from "@sometimes/field";
import { FAILING_ROUND, makeDataset, SCALES, textOf } from "@sometimes/fixtures";
import { PRESETS } from "@sometimes/presets/bundled";
import { describe, expect, it } from "vitest";
import { assemble, MAX_INK_COPIES } from "./index";

/** A preset by id (the list is sorted by id, so tests name the one they mean). */
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;

const raster = canvasRasterizer(createCanvas, "PingFang SC, Songti SC, sans-serif");
const ds = makeDataset(300);

describe("assemble", () => {
  // Ink presets need a handwritten character, which the 30-fragment day does not have.
  const cases = PRESETS.flatMap((p) => SCALES.map((n) => [p.id, n, p] as const)).filter(
    ([, n, p]) => !p.ink || makeDataset(n).inks.length,
  );
  it.each(cases)("%s at %i covers every fragment kind and contributor", (_, n, p) => {
    const ds = makeDataset(n);
    const a = assemble(p.build(textOf(ds)), ds, { raster });
    expect(a.coverage.missingKinds).toEqual([]);
    expect(a.coverage.lostChars).toEqual([]);
    expect(a.coverage.uncoveredContributors).toEqual([]);
    expect(assemble(p.build(textOf(ds)), ds, { raster })).toEqual(a);
  });

  it("samples dense overlays and keeps every source", () => {
    const big = makeDataset(3000);
    const doc = preset("bing-numeral-cloud").build(big.editor);
    doc.layers.push({ id: "ink", type: "ink", box: [500, 120, 300, 300], props: { char: "困" } });
    const a = assemble(doc, big, { raster });
    const kun = a.input.data.inks.困!;
    expect(kun.items).toHaveLength(MAX_INK_COPIES);
    expect(kun.srcs).toHaveLength(kun.count);
  });

  it("resolves grid boxes and themes", () => {
    const a = assemble(FAILING_ROUND.build(ds.editor), ds, { raster });
    expect(a.input.theme.paper).toBe("#f3efe6");
    expect(a.input.layers.find((l) => l.id === "rare")?.box).toEqual([640, 1224, 300, 40]);
  });
});
