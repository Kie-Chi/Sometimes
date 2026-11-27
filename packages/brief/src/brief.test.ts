import { addDays } from "@sometimes/almanac";
import { DATE, makeDataset } from "@sometimes/fixtures";
import { RULES } from "@sometimes/lint";
import { PRESETS, SKILL } from "@sometimes/presets/bundled";
import { brief, toolDefinitions } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { buildBrief, describeComposition, recentEntry } from "./index";

/** A preset by id (the list is sorted by id, so tests name the one they mean). */
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;

const ds = makeDataset(300);
const guide = SKILL.guide;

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
    expect(s).toMatchObject({ recentDateStyles: [], recentArrangements: [] });
    const day = (date: string) => buildBrief(makeDataset(30, { date }), { guide }).signals;
    // 大雪 starts on 2026-12-07; 2026-12-01 is a 1st; 2026-12-09 is 十一月初一.
    expect(day("2026-12-07").jieqi).toBe(true);
    expect(day("2026-12-01").firstOfMonth).toBe(true);
    expect(day("2026-12-09").newMoon).toBe(true);
  });

  it("lists the date styles and arrangements of recent editions, newest first", () => {
    const recent = ["jia-numeral-cloud", "yi-glyph-day"]
      .map(preset)
      .map((p, i) => recentEntry(addDays(DATE, -1 - i), p.build(ds.editor), p.id));
    const s = buildBrief(ds, { guide, recent }).signals;
    expect(s.recentDateStyles).toEqual(["numeral@1", "masthead@1"]);
    expect(s.recentArrangements).toEqual(["cloud@1", "glyph@1"]);
  });

  it("is deterministic per date and differs across dates", () => {
    expect(buildBrief(makeDataset(300), { guide })).toEqual(buildBrief(ds, { guide }));
    const other = buildBrief(makeDataset(300, { date: addDays(DATE, 1) }), { guide });
    expect(other.edition.no).toBe(332);
    expect(other.editor.question).not.toBe(buildBrief(ds, { guide }).editor.question);
    expect(other.hotWords).not.toEqual(buildBrief(ds, { guide }).hotWords);
  });

  it("describes recent layouts with fingerprints", () => {
    const recent = ["jia-numeral-cloud", "yi-month-circle", "yi-postmark-arch"]
      .map(preset)
      .map((p, i) => recentEntry(addDays(DATE, -1 - i), p.build(ds.editor), p.id));
    const b = buildBrief(ds, { guide, recent, headline: null });
    expect(b.recent).toHaveLength(3);
    expect(b.recent[0]!.fingerprint).toHaveLength(60);
    expect(b.recent[0]!.summary).toMatch(/宣纸主题，素底，日期大数.*碎片场字场/);
    expect(b.headline).toBeNull();
    expect(describeComposition(preset("yi-glyph-day").build(ds.editor))).toMatch(/^夜主题，星空/);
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
