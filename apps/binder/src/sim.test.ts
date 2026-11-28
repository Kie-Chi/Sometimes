import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildBrief, recentEntry } from "@sometimes/brief";
import { compose, type LayoutRunner, pickFallback, pickHeadline } from "@sometimes/composer";
import { makeDataset, textOf } from "@sometimes/fixtures";
import { loadPresets, loadSkill } from "@sometimes/presets/node";
import { describe, expect, it } from "vitest";
import { candidates, fakeEditor, mirror } from "./fake";
import { promote } from "./library";
import { usedOf, variety } from "./variety";

const SKILL = loadSkill();
const PRESETS = SKILL.presets;
const guide = SKILL.guide;
/** A preset by id (the list is sorted by id, so tests name the one they mean). */
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;

const ds = makeDataset(300, { date: "2026-12-31" });
const sentences = ds.fragments
  .filter((f) => f.type === "sentence")
  .map((f) => ({ id: f.id, contributor: f.contributor, text: f.text! }));

const runner = (okFrom: number): LayoutRunner & { calls: number } => {
  const r = {
    calls: 0,
    run: async () => ({ ok: ++r.calls >= okFrom, issues: [] }),
  };
  return r;
};

describe("fake editor", () => {
  it("picks a valid headline from two people", async () => {
    const res = await pickHeadline({ model: fakeEditor(PRESETS), sentences, seed: ds.seed });
    expect(res.source).toBe("model");
    expect(res.headline).toHaveLength(2);
  });

  it("tries candidates until one passes, then submits", async () => {
    const brief = buildBrief(ds, { guide, headline: null, recent: [] });
    const r = runner(2);
    const res = await compose({ model: fakeEditor(PRESETS), brief, runner: r, presets: PRESETS });
    expect(res.submitted).toBe(true);
    expect(res.rounds).toBe(2);
    expect(res.previews).toBe(2);
    expect(res.doc).toEqual(candidates(PRESETS, brief)[1]);
  });

  it("avoids layouts like recent editions", () => {
    const recent = PRESETS.map((p, i) => recentEntry(`2026-11-2${i}`, p.build(textOf(ds)), p.id)).reverse();
    const brief = buildBrief(ds, { guide, headline: null, recent });
    const first = recentEntry("x", candidates(PRESETS, brief)[0]!);
    expect(brief.recent.some((r) => r.fingerprint === first.fingerprint)).toBe(false);
    // ...and never repeats the last edition's arrangement (L21).
    expect(first.arrangement).not.toBe(brief.recent[0]!.arrangement);
  });

  it("gives up after the round budget", async () => {
    const brief = buildBrief(ds, { guide, headline: null, recent: [] });
    const res = await compose({ model: fakeEditor(PRESETS), brief, runner: runner(99), presets: PRESETS });
    expect(res.submitted).toBe(false);
    expect(res.rounds).toBe(4);
  });
});

describe("variety", () => {
  it("counts each value, repeats of the one before and the longest run", () => {
    const rows = ["bing-numeral-cloud", "bing-numeral-cloud", "ding-words-grid", "bing-numeral-cloud"].map(
      (id) => usedOf(preset(id).build(textOf(ds))),
    );
    const v = variety(rows);
    expect(v.arrangement.counts).toEqual({ "cloud@1": 3, "grid@1": 1 });
    expect(v.arrangement.repeats).toBe(1);
    expect(v.arrangement.longestRun).toBe(2);
    expect(v.hero.counts.date).toBe(1);
  });
});

describe("preset:promote", () => {
  it("promoted layouts join the fallback pool", () => {
    const root = mkdtempSync(join(tmpdir(), "promote-"));
    const editions = join(root, "editions");
    const skill = join(root, "skill");
    const doc = mirror(preset("bing-numeral-cloud").build(ds.editor));
    mkdirSync(join(editions, "2026-12-31"), { recursive: true });
    writeFileSync(join(editions, "2026-12-31", "composition.json"), JSON.stringify({ source: "agent", doc }));
    const t = promote("2026-12-31", { editions, skill });
    expect(JSON.stringify(t)).not.toContain(ds.editor.question);
    const lib = loadPresets(join(skill, "presets"));
    expect(lib.map((p) => p.id)).toEqual(["ed-2026-12-31"]);
    // Every built-in preset was used recently, so the fallback must take the promoted one.
    const recent = PRESETS.map((p, i) => recentEntry(`2026-11-2${i}`, p.build(textOf(ds)), p.id));
    const fb = pickFallback([...PRESETS, ...lib], recent, ds.seed, ds.editor);
    expect(fb.preset.id).toBe("ed-2026-12-31");
    expect(JSON.stringify(fb.doc)).toContain(ds.editor.question);
  });
});
