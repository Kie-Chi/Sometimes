import { addDays } from "@sometimes/almanac";
import { encodedStrokes, LIMITS } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { DATE, longHeadline, makeDataset, SCALES } from "./index";

describe("fixtures", () => {
  it.each(SCALES)("builds %i fragments deterministically", (n) => {
    const a = makeDataset(n);
    expect(a.fragments).toHaveLength(n);
    expect(makeDataset(n)).toEqual(a);
    expect(a.hours.reduce((s, x) => s + x, 0)).toBe(n);
    expect(a.headline.map((h) => h.src)).toEqual(["frg_A1", "frg_B7", "frg_C3"]);
    expect(a.field.words.find((w) => w.text === "蘸水笔")).toMatchObject({
      rare: true,
      count: 1,
      srcs: ["frg_1xZ9"],
    });
    for (const g of a.fragments.filter((f) => f.type === "glyph"))
      expect(encodedStrokes.safeParse(g.strokes).success).toBe(true);
  });

  it("aggregates handwriting into word counts and overlays", () => {
    const d = makeDataset(3000);
    const kun = d.field.words.find((w) => w.text === "困")!;
    const ink = d.inks.find((i) => i.char === "困")!;
    expect(kun.ink).toBe(ink.count);
    expect(kun.srcs.length).toBe(kun.count);
    expect(d.field.glyphs.length + d.inks.reduce((s, i) => s + i.count, 0)).toBe(d.stats.glyphs);
    expect(d.no).toBe(331);
  });

  it("varies by date and stays deterministic per date", () => {
    const days = Array.from({ length: 14 }, (_, i) => makeDataset(300, { date: addDays(DATE, i) }));
    expect(new Set(days.map((d) => d.editor.question)).size).toBe(14);
    expect(
      new Set(
        days.map((d) =>
          d.field.words
            .map((w) => w.text)
            .sort()
            .join(),
        ),
      ).size,
    ).toBe(14);
    expect(new Set(days.map((d) => d.inks[0]?.char)).size).toBeGreaterThan(1);
    expect(makeDataset(300, { date: addDays(DATE, 3) })).toEqual(days[3]);
    for (const d of days) {
      expect(d.fragments.every((f) => f.at.startsWith(d.date) || f.at.startsWith(addDays(d.date, -1)))).toBe(
        true,
      );
      expect(d.no).toBe(days[0]!.no + days.indexOf(d));
    }
  });

  it("builds the longest headline from whole sentences by different people", () => {
    for (const n of SCALES) {
      const ds = makeDataset(n);
      const h = longHeadline(ds);
      const by = new Map(ds.fragments.map((f) => [f.id, f]));
      expect(h.length).toBeGreaterThanOrEqual(2);
      expect([...h.map((p) => p.text).join("")].length).toBeLessThanOrEqual(LIMITS.headlineChars);
      expect([...h.map((p) => p.text).join("")].length).toBeGreaterThan(LIMITS.headlineChars - 8);
      expect(new Set(h.map((p) => by.get(p.src)!.contributor)).size).toBe(h.length);
      for (const p of h) expect(by.get(p.src)!.text!.startsWith(p.text)).toBe(true);
    }
  });
});
