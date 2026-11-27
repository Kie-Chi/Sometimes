import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { composition } from "@sometimes/spec";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../../../examples/editions");
const read = (d: string, f: string) => JSON.parse(readFileSync(resolve(ROOT, d, f), "utf8"));

/** examples/editions/<date>: the stored stage spec (`pnpm render` redraws it) and the editor's composition. */
describe("example editions", () => {
  const days = readdirSync(ROOT);
  it("exist", () => expect(days.length).toBeGreaterThan(0));
  it.each(days)("%s pairs a stage spec with its composition", (d) => {
    const spec = read(d, "spec.json");
    const doc = read(d, "composition.json").doc;
    expect(composition.safeParse(doc).error).toBeUndefined();
    expect(spec.canvas).toEqual({ w: 900, h: 1500 });
    expect(spec.data.date).toBeTruthy();
    expect(spec.layers.map((l: { id: string }) => l.id)).toEqual(doc.layers.map((l: { id: string }) => l.id));
    for (const l of spec.layers) if (l.type === "field") expect(l.field.items.length).toBeGreaterThan(0);
  });
});
