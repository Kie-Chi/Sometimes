import { addDays } from "@sometimes/almanac";
import { DATE, makeDataset } from "@sometimes/fixtures";
import { HERO, RULES } from "@sometimes/lint";
import { PRESETS, SKILL } from "@sometimes/presets/bundled";
import { brief, type CompositionInput, toolDefinitions } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { buildBrief, describeComposition, heroOf, recentEntry } from "./index";

/** A preset by id (the list is sorted by id, so tests name the one they mean). */
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;

const ds = makeDataset(300);
const guide = SKILL.guide;

type Layer = CompositionInput["layers"][number];
/**
 * A fixed page independent of the shipped presets: paper, plain, a numeral date, a kai headline
 * and a songti word field, with `over` merged in and `map` applied to each layer.
 */
function page(over: Partial<CompositionInput> = {}, map: (l: Layer) => Layer = (l) => l): CompositionInput {
  const doc = {
    theme: { preset: "paper" },
    background: { generator: "plain@1", params: {} },
    layers: [
      { id: "mark", type: "mark", box: [72, 56, 400, 30], props: { style: "corner" } },
      { id: "date", type: "date", box: [72, 110, 400, 300], props: { style: "numeral@1" } },
      { id: "head", type: "headline", box: [480, 110, 348, 200], props: { size: 30, font: "kai@1" } },
      { id: "field", type: "field", box: [72, 700, 600, 500], props: { arrangement: "cloud@1" } },
      { id: "q", type: "question", box: [72, 1384, 756, 44], props: { text: "{{question}}" } },
    ],
    ...over,
  } as CompositionInput;
  return { ...doc, layers: doc.layers.map(map) };
}

describe("brief", () => {
  it("summarizes an edition", () => {
    const b = buildBrief(ds, { guide });
    expect(brief.safeParse(b).success).toBe(true);
    expect(b.edition).toMatchObject({ date: DATE, no: 331 });
    expect(b.almanac).toMatchObject({ jieqi: "小雪", jieqiDay: 6, sunrise: "07:12", sunset: "16:51" });
    expect(b.counts.fragments).toBe(300);
    expect(b.hotWords.length).toBeLessThanOrEqual(30);
    expect(b.hotWords[0]!.count).toBeGreaterThanOrEqual(b.hotWords[1]!.count);
    expect(b.hotWords.find((w) => w.text === "困")!.ink).toBeGreaterThan(8);
    expect(b.rareWords[0]).toBe("蘸水笔");
    expect(b.inks[0]).toMatchObject({ char: "困" });
    expect(b.sentences.sample.length).toBeLessThanOrEqual(12);
    expect(b.hours.perHour.reduce((s, x) => s + x, 0)).toBe(300);
    expect(b.guide.required).toContain("headline");
    expect(b.guide).toMatchObject({ rounds: 4, previews: 3 });
    expect(b.guide.rules).toHaveLength(RULES.length);
    expect(b.guide.style).toBe(guide);
  });

  it("reads today's signals", () => {
    const s = buildBrief(ds, { guide }).signals;
    expect(s.words).toBe(ds.field.words.length);
    const total = ds.field.words.reduce((n, w) => n + w.count, 0);
    const top = Math.max(...ds.field.words.map((w) => w.count));
    expect(s.headShare).toBeCloseTo(top / total, 2);
    expect(s.headShare).toBeGreaterThan(0);
    expect(s.peakShare).toBeGreaterThan(0.125);
    expect(s.peakShare).toBeLessThanOrEqual(1);
    // 2026-11-27 is day 6 of 小雪, not a 1st, lunar 十月初八.
    expect(s).toMatchObject({ jieqi: false, firstOfMonth: false, newMoon: false });
    expect(s).toMatchObject({
      recentHeroes: [],
      recentDateStyles: [],
      recentArrangements: [],
      recentThemes: [],
      recentBackgrounds: [],
      recentFonts: [],
    });
    const day = (date: string) => buildBrief(makeDataset(30, { date }), { guide }).signals;
    // 大雪 starts on 2026-12-07; 2026-12-01 is a 1st; 2026-12-09 is 十一月初一.
    expect(day("2026-12-07").jieqi).toBe(true);
    expect(day("2026-12-01").firstOfMonth).toBe(true);
    expect(day("2026-12-09").newMoon).toBe(true);
  });

  it("lists what recent editions used, newest first", () => {
    const a = page({ theme: { preset: "night" }, background: { generator: "stars@1", params: {} } });
    const b = page({}, (l) => (l.type === "date" ? { ...l, props: { ...l.props, style: "month@1" } } : l));
    const recent = [recentEntry(addDays(DATE, -1), a), recentEntry(addDays(DATE, -2), b)];
    const s = buildBrief(ds, { guide, recent }).signals;
    expect(s.recentDateStyles).toEqual(["numeral@1", "month@1"]);
    expect(s.recentArrangements).toEqual(["cloud@1", "cloud@1"]);
    expect(s.recentThemes).toEqual(["night", "paper"]);
    expect(s.recentBackgrounds).toEqual(["stars@1", "plain@1"]);
    expect(s.recentFonts).toEqual(["kai@1+songti@1", "kai@1+songti@1"]);
    expect(s.recentHeroes).toEqual(["field", "field"]);
  });

  it("tells the hero from the composition", () => {
    const with_ = (type: string, props: Record<string, unknown>) =>
      page({}, (l) => (l.type === type ? ({ ...l, props: { ...l.props, ...props } } as Layer) : l));
    expect(heroOf(page())).toBe("field");
    // A field reduced to dots leaves the date to lead.
    const quiet = with_("field", { params: { top: HERO.fieldTop } });
    expect(heroOf(quiet)).toBe("date");
    const big = (doc: CompositionInput) => ({
      ...doc,
      layers: doc.layers.map((l) =>
        l.type === "headline" ? { ...l, props: { ...l.props, size: HERO.headlineFs } } : l,
      ),
    });
    expect(heroOf(big(quiet) as CompositionInput)).toBe("headline");
    const ink = {
      ...quiet,
      layers: [
        ...quiet.layers,
        { id: "ink", type: "ink", box: [72, 500, HERO.inkSide, HERO.inkSide], props: { char: "月" } },
      ],
    } as CompositionInput;
    expect(heroOf(ink)).toBe("ink");
  });

  it("is deterministic per date and differs across dates", () => {
    expect(buildBrief(makeDataset(300), { guide })).toEqual(buildBrief(ds, { guide }));
    const other = buildBrief(makeDataset(300, { date: addDays(DATE, 1) }), { guide });
    expect(other.edition.no).toBe(332);
    expect(other.editor.question).not.toBe(buildBrief(ds, { guide }).editor.question);
    expect(other.hotWords).not.toEqual(buildBrief(ds, { guide }).hotWords);
  });

  it("describes recent layouts with fingerprints", () => {
    const recent = ["bing-numeral-cloud", "bing-month-circle", "bing-postmark-arch"]
      .map(preset)
      .map((p, i) => recentEntry(addDays(DATE, -1 - i), p.build(ds.editor), p.id));
    const b = buildBrief(ds, { guide, recent, headline: null });
    expect(b.recent).toHaveLength(3);
    expect(b.recent[0]!.fingerprint).toHaveLength(60);
    expect(b.recent[0]!.summary).toMatch(/宣纸主题，.*日期大数.*碎片场字场/);
    expect(b.headline).toBeNull();
    expect(describeComposition(preset("bing-glyph-day").build(ds.editor))).toMatch(/^夜主题，星空/);
  });

  it("exports tool definitions as JSON Schema", () => {
    const defs = toolDefinitions();
    expect(defs.map((d) => d.function.name)).toEqual([
      "get_brief",
      "list_components",
      "try_layout",
      "submit",
    ]);
    const tl = defs[2]!.function.parameters as { properties: Record<string, unknown>; required: string[] };
    expect(Object.keys(tl.properties)).toEqual(["doc", "preview"]);
    expect(tl.required).toEqual(["doc"]);
    expect(JSON.stringify(tl)).toContain("headline");
  });
});
