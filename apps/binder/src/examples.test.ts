import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ARRANGEMENT_IDS, composition, DATE_STYLE_IDS, FONT_IDS } from "@sometimes/spec";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../../../examples");
const read = (dir: string, f: string) => JSON.parse(readFileSync(resolve(ROOT, dir, f), "utf8"));

/** A stored stage spec (`pnpm render` redraws it) paired with the composition it was drawn from. */
function checkPair(dir: string) {
  const spec = read(dir, "spec.json");
  const doc = read(dir, "composition.json").doc;
  expect(composition.safeParse(doc).error).toBeUndefined();
  expect(spec.canvas).toEqual({ w: 900, h: 1500 });
  expect(spec.data.date).toBeTruthy();
  expect(spec.layers.map((l: { id: string }) => l.id)).toEqual(doc.layers.map((l: { id: string }) => l.id));
  for (const l of spec.layers) if (l.type === "field") expect(l.field.items.length).toBeGreaterThan(0);
  return { spec, doc };
}

/** examples/editions: the fake editor's pages; examples/editions-astra: a real model's (astra). */
describe.each(["editions", "editions-astra"])("example %s", (set) => {
  const days = readdirSync(resolve(ROOT, set));
  it("exist", () => expect(days.length).toBeGreaterThan(0));
  it.each(days)("%s pairs a stage spec with its composition", (d) => void checkPair(`${set}/${d}`));
});

/** examples/styles/<id>: one page for every registered date style, arrangement and font. */
describe("example styles", () => {
  const ids = [...DATE_STYLE_IDS, ...ARRANGEMENT_IDS, ...FONT_IDS];
  it("cover every registry entry, and nothing else", () => {
    expect(readdirSync(resolve(ROOT, "styles")).sort()).toEqual([...ids].sort());
  });
  it.each(ids)("%s is drawn on its page", (id) => {
    const { spec, doc } = checkPair(`styles/${id}`);
    const used = doc.layers.flatMap((l: { type: string; props?: Record<string, unknown> }) => [
      l.type === "date" ? (l.props?.style ?? "numeral@1") : undefined,
      l.type === "field" ? (l.props?.arrangement ?? "cloud@1") : undefined,
      l.props?.font,
    ]);
    expect(used).toContain(id);
    if ((FONT_IDS as readonly string[]).includes(id)) expect(Object.keys(spec.fonts)).toContain(id);
  });
});
