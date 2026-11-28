import { buildBrief, recentEntry } from "@sometimes/brief";
import { call, compose, scriptedModel } from "@sometimes/composer";
import { FAILING_ROUND, makeDataset, textOf } from "@sometimes/fixtures";
import { presetsFor } from "@sometimes/presets";
import { loadSkill } from "@sometimes/presets/node";
import type { CompositionInput } from "@sometimes/spec";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type EditionConfig, openStage, type Stage, stageRunner } from "./stage";

const SKILL = loadSkill();
const PRESETS = SKILL.presets;
/** A preset by id (the list is sorted by id, so tests name the one they mean). */
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;

const ds = makeDataset(300);
const cfg: EditionConfig = { date: ds.date, n: 300, dataset: ds, headline: ds.headline, recent: [] };
const good = preset("bing-numeral-cloud").build(ds.editor);
let stage: Stage;

beforeAll(async () => {
  stage = await openStage();
}, 90_000);
afterAll(() => stage?.close());

describe("stage runner", () => {
  it("runs the composer loop on the real stage with an annotated 1024px preview", async () => {
    const evil: CompositionInput = {
      ...good,
      layers: [
        ...good.layers,
        {
          id: "deco",
          type: "custom",
          box: [620, 40, 200, 200],
          svg: "<svg viewBox='0 0 9 9'><use href='http://x/y#z'/></svg>",
        },
      ],
    };
    const decorated: CompositionInput = {
      ...good,
      background: {
        generator: "custom",
        svg: "<svg viewBox='0 0 900 1500'><rect width='900' height='1500' fill='#f3efe6'/><circle cx='780' cy='1380' r='90' fill='#b8381f' opacity='0.25'/></svg>",
      },
      layers: [
        ...good.layers,
        {
          id: "deco",
          type: "custom",
          box: [720, 560, 100, 100],
          svg: "<svg viewBox='0 0 10 10'><circle cx='5' cy='5' r='4' fill='#b8381f'/></svg>",
        },
      ],
    };
    // A decoration under the mark must fail L5: contrast sampling includes custom graphics.
    const underMark = {
      ...decorated,
      layers: decorated.layers.map((l) => (l.id === "deco" ? { ...l, box: [110, 40, 54, 54] } : l)),
    };
    const model = scriptedModel([
      call("try_layout", { doc: good, preview: true }),
      call("try_layout", { doc: evil }),
      call("try_layout", { doc: underMark }),
      call("try_layout", { doc: decorated }),
      call("submit"),
    ]);
    const runner = stageRunner(stage, cfg);
    const res = await compose({
      model,
      brief: buildBrief(ds, { guide: SKILL.guide }),
      runner,
      presets: PRESETS,
    });
    const results = res.turns.flatMap((t) =>
      t.results.map((r) => r.result as { ok: boolean; issues: { rule: string }[] }),
    );
    expect(results[0]).toMatchObject({ ok: true, issues: [] });
    expect(results[1]!.issues.every((i) => i.rule === "S5")).toBe(true);
    // (It also sits in the page margin, L14.)
    expect(results[2]!.issues.filter((i) => i.rule !== "L14")).toEqual([
      expect.objectContaining({ rule: "L5", layer: "mark" }),
    ]);
    expect(results[3]).toMatchObject({ ok: true });
    expect(res).toMatchObject({ submitted: true, rounds: 4, previews: 1, doc: decorated });

    const image = model.requests[1]!.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : []));
    const url = image.find((p) => p.type === "image_url")!.image_url.url;
    expect(url).toMatch(/^data:image\/jpeg;base64,/);
    const size = await stage.page.evaluate(async (u) => {
      const i = new Image();
      i.src = u;
      await i.decode();
      return [i.naturalWidth, i.naturalHeight];
    }, url);
    expect(size).toEqual([614, 1024]);

    // The decorated round rendered the rasterized PNGs, never the SVG source.
    const imgs = await stage.page.$$eval(".sm-layer img", (els) =>
      els.map((e) => [(e as HTMLImageElement).src.slice(0, 22), (e as HTMLImageElement).naturalWidth]),
    );
    expect(imgs).toEqual([["data:image/png;base64,", 200]]);
    const bg = (res.run!.stage as { background: { src: string } }).background.src;
    expect(bg.startsWith("data:image/png;base64,")).toBe(true);
  }, 90_000);

  it("reports lint issues and L7 against recent editions", async () => {
    const runner = stageRunner(stage, {
      ...cfg,
      recent: [{ name: "2026-11-26", fingerprint: recentEntry("2026-11-26", good).fingerprint }],
    });
    const failing = await stageRunner(stage, cfg).run(FAILING_ROUND.build(ds.editor), {
      preview: false,
      customSrc: {},
    });
    expect(new Set(failing.issues.filter((i) => /^L([1-9]|1[01])$/.test(i.rule)).map((i) => i.rule))).toEqual(
      new Set(["L2", "L3", "L4", "L5"]),
    );
    const same = await runner.run(good, { preview: false, customSrc: {} });
    expect(same.issues.map((i) => i.rule)).toEqual(["L7"]);
    const other = await runner.run(preset("bing-glyph-day").build(ds.editor), {
      preview: false,
      customSrc: {},
    });
    expect(other.ok).toBe(true);
  }, 90_000);

  it("samples custom graphics for text contrast (L5)", async () => {
    const dark: CompositionInput = {
      ...good,
      background: {
        generator: "custom",
        svg: "<svg viewBox='0 0 9 15'><rect width='9' height='15' fill='#151515'/></svg>",
      },
    };
    const res = await compose({
      model: scriptedModel([call("try_layout", { doc: dark }), { role: "assistant", content: "停" }]),
      brief: buildBrief(ds, { guide: SKILL.guide }),
      runner: stageRunner(stage, cfg),
      presets: PRESETS,
    });
    const r = res.turns[0]!.results[0]!.result as { issues: { rule: string }[] };
    expect(r.issues.filter((i) => i.rule === "L5").length).toBeGreaterThan(3);
  }, 90_000);

  it.each(["2026-11-27", "2026-12-09"])(
    "every preset passes lint with its real fonts on %s",
    async (date) => {
      const d = makeDataset(300, { date });
      const runner = stageRunner(stage, { date, n: 300, dataset: d, headline: d.headline, recent: [] });
      const failed: string[] = [];
      for (const p of presetsFor(PRESETS, textOf(d))) {
        const res = await runner.run(p.build(textOf(d)), { preview: false, customSrc: {} });
        for (const i of res.issues) failed.push(`${p.id} ${i.rule} ${i.detail}`);
      }
      expect(failed).toEqual([]);
    },
    120_000,
  );

  it("renders a layout the same whatever the page drew before (NFR-4)", async () => {
    // GPU rasterization made text edges depend on earlier frames (seen with a vertical date).
    const fresh = await openStage();
    const d = makeDataset(30);
    const runner = stageRunner(fresh, { date: d.date, n: 30, dataset: d, headline: d.headline, recent: [] });
    const doc = preset("bing-vertical-grid").build(d.editor);
    await runner.run(doc, { preview: false, customSrc: {} });
    const first = await runner.screenshot();
    // Draw the presets before it in a second fresh page, then it.
    const other = await openStage();
    const second = stageRunner(other, { date: d.date, n: 30, dataset: d, headline: d.headline, recent: [] });
    for (const p of PRESETS.slice(0, PRESETS.indexOf(preset("bing-vertical-grid"))))
      await second.run(p.build(d.editor), { preview: false, customSrc: {} });
    await second.run(doc, { preview: false, customSrc: {} });
    const again = await second.screenshot();
    await other.close();
    await fresh.close();
    expect(again.equals(first)).toBe(true);
  }, 120_000);
});
