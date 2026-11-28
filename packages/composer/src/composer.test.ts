import { buildBrief, recentEntry } from "@sometimes/brief";
import { DATE, makeDataset, textOf } from "@sometimes/fixtures";
import { SIMILARITY_THRESHOLD } from "@sometimes/lint";
import { PRESETS, SKILL } from "@sometimes/presets/bundled";
import type { CompositionInput } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import {
  arrangementOf,
  call,
  compose,
  composeOrFallback,
  type LayoutRunner,
  maxSimilarity,
  pickFallback,
  say,
  scriptedModel,
} from "./index";

/** A preset by id (the list is sorted by id, so tests name the one they mean). */
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;

const ds = makeDataset(300);
const good = preset("bing-numeral-cloud").build(ds.editor);
const bad: CompositionInput = {
  ...good,
  layers: [...good.layers, { ...good.layers.find((l) => l.id === "q")!, id: "bad" }],
};
const recent = ["bing-month-circle", "bing-postmark-arch", "bing-glyph-day"]
  .map(preset)
  .map((p, i) => recentEntry(`2026-11-2${6 - i}`, p.build(ds.editor), p.id));
const brief = buildBrief(ds, { guide: SKILL.guide, recent });

function stubRunner() {
  const calls: { doc: CompositionInput; preview: boolean; customSrc: Record<string, string> }[] = [];
  const runner: LayoutRunner = {
    async run(doc, o) {
      calls.push({ doc, ...o });
      const isBad = doc.layers.some((l) => l.id === "bad");
      return {
        ok: !isBad,
        issues: isBad ? [{ rule: "L3", layer: "bad", detail: "与 date 重叠" }] : [],
        ...(o.preview ? { preview: "data:image/jpeg;base64,AAAA" } : {}),
      };
    },
  };
  return { runner, calls };
}
const run = (script: Parameters<typeof scriptedModel>[0], extra = {}) => {
  const model = scriptedModel(script);
  const { runner, calls } = stubRunner();
  return { model, calls, go: () => compose({ model, brief, runner, presets: PRESETS, ...extra }) };
};
const toolResult = (res: Awaited<ReturnType<typeof compose>>, tool: string, nth = 0) =>
  res.turns.flatMap((t) => t.results).filter((r) => r.tool === tool)[nth]?.result as Record<string, unknown>;

describe("compose loop", () => {
  it("runs brief → components → try_layout with preview → submit", async () => {
    const t = run([
      call("get_brief"),
      call("list_components"),
      call("try_layout", { doc: good, preview: true }),
      call("submit"),
    ]);
    const res = await t.go();
    expect(res).toMatchObject({ submitted: true, rounds: 1, previews: 1, doc: good });
    expect(toolResult(res, "get_brief")).toEqual(brief);
    expect((toolResult(res, "list_components").examples as unknown[]).length).toBe(3);
    expect(toolResult(res, "try_layout")).toMatchObject({ ok: true, previewsLeft: 2, roundsLeft: 3 });
    expect(t.calls[0]!.preview).toBe(true);
    // The preview image is shown to the model as a user message after the tool results.
    const last = t.model.requests[3]!.messages.at(-1)!;
    expect(last.role).toBe("user");
    expect(JSON.stringify(last.content)).toContain("data:image/jpeg;base64,AAAA");
    expect(t.model.requests[0]!.tools!.map((d) => d.function.name)).toEqual([
      "get_brief",
      "list_components",
      "try_layout",
      "submit",
    ]);
  });

  it("only submits after the latest round is ok", async () => {
    const t = run([
      call("submit"),
      call("try_layout", { doc: bad }),
      call("submit"),
      call("try_layout", { doc: good }),
      call("try_layout", { doc: bad }),
      call("submit"),
      call("try_layout", { doc: good }),
      call("submit"),
    ]);
    const res = await t.go();
    expect(toolResult(res, "submit", 0)).toEqual({ ok: false, error: "NO_LAYOUT" });
    expect(toolResult(res, "submit", 1)).toEqual({ ok: false, error: "NOT_OK" });
    expect(toolResult(res, "submit", 2)).toEqual({ ok: false, error: "NOT_OK" });
    expect(toolResult(res, "submit", 3)).toEqual({ ok: true });
    expect(res).toMatchObject({ submitted: true, rounds: 4, doc: good });
  });

  it("caps previews at 3 and reports PREVIEW_EXHAUSTED while still linting", async () => {
    const t = run([1, 2, 3, 4].map(() => call("try_layout", { doc: bad, preview: true })));
    const res = await t.go();
    expect(t.calls.map((c) => c.preview)).toEqual([true, true, true, false]);
    const fourth = toolResult(res, "try_layout", 3);
    expect(fourth).toMatchObject({ ok: false, error: "PREVIEW_EXHAUSTED", previewsLeft: 0, roundsLeft: 0 });
    expect((fourth.issues as unknown[]).length).toBe(1);
    expect(res).toMatchObject({ submitted: false, rounds: 4, previews: 3, reason: "rounds exhausted" });
    // Only three images reached the model.
    const images = t.model.requests
      .at(-1)!
      .messages.filter((m) => JSON.stringify(m.content).includes("image_url"));
    expect(images).toHaveLength(3);
  });

  it("refuses a fifth round", async () => {
    const t = run([
      ...[1, 2, 3].map(() => call("try_layout", { doc: bad })),
      call("try_layout", { doc: good }),
      call("try_layout", { doc: good }),
      call("submit"),
    ]);
    const res = await t.go();
    expect(toolResult(res, "try_layout", 4)).toMatchObject({ ok: false, error: "ROUNDS_EXHAUSTED" });
    expect(t.calls).toHaveLength(4);
    expect(res).toMatchObject({ submitted: true, rounds: 4 });
  });

  it("counts an invalid doc as a round without rendering", async () => {
    const t = run([
      call("try_layout", { doc: { layers: "nope" } }),
      call("try_layout", "not json"),
      say("算了"),
    ]);
    const res = await t.go();
    expect(toolResult(res, "try_layout")).toMatchObject({ ok: false, error: "INVALID_DOC", roundsLeft: 3 });
    expect(toolResult(res, "try_layout", 1)).toMatchObject({ error: "INVALID_DOC", roundsLeft: 2 });
    expect(t.calls).toHaveLength(0);
    expect(res).toMatchObject({ submitted: false, reason: "model stopped without submitting" });
  });

  it("blocks malicious custom SVG before rendering and rasterizes legal ones", async () => {
    const evil: CompositionInput = {
      ...good,
      layers: [
        ...good.layers,
        {
          id: "deco",
          type: "custom",
          box: [600, 40, 200, 200],
          svg: '<svg viewBox="0 0 10 10"><text>广告</text><script>alert(1)</script></svg>',
        },
      ],
    };
    const legal: CompositionInput = {
      ...good,
      background: {
        generator: "custom",
        svg: '<svg viewBox="0 0 9 15"><circle cx="4" cy="7" r="3" fill="#b8381f"/></svg>',
      },
      layers: [
        ...good.layers,
        {
          id: "deco",
          type: "custom",
          box: [600, 40, 200, 200],
          svg: '<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>',
        },
      ],
    };
    const t = run([call("try_layout", { doc: evil }), call("try_layout", { doc: legal }), call("submit")]);
    const res = await t.go();
    const first = toolResult(res, "try_layout");
    expect(first.ok).toBe(false);
    expect(first.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ rule: "S5", layer: "deco", detail: "<text>" })]),
    );
    expect(t.calls).toHaveLength(1);
    expect(Object.keys(t.calls[0]!.customSrc).sort()).toEqual(["background", "deco"]);
    expect(t.calls[0]!.customSrc.deco).toMatch(/^data:image\/png;base64,/);
    expect(res.submitted).toBe(true);
  });

  it("lets image moderation reject a custom graphic", async () => {
    const doc: CompositionInput = {
      ...good,
      layers: [
        ...good.layers,
        {
          id: "deco",
          type: "custom",
          box: [600, 40, 200, 200],
          svg: '<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>',
        },
      ],
    };
    const t = run([call("try_layout", { doc }), say("放弃")], {
      moderateImage: async () => ({ pass: false, reason: "OCR 识别出文字" }),
    });
    const res = await t.go();
    expect(toolResult(res, "try_layout").issues).toEqual([
      { rule: "S5", layer: "deco", detail: "moderation: OCR 识别出文字" },
    ]);
  });
});

describe("fallback", () => {
  it("falls back to a preset unlike recent editions when the model gives up", async () => {
    const model = scriptedModel([call("get_brief"), call("try_layout", { doc: bad }), say("我不会")]);
    const { runner, calls } = stubRunner();
    const res = await composeOrFallback({ model, brief, runner, presets: PRESETS });
    expect(res.source).toBe("preset");
    expect(recent.map((r) => r.preset)).not.toContain(res.presetId);
    expect(maxSimilarity(res.final.doc, recent).value).toBeLessThanOrEqual(SIMILARITY_THRESHOLD);
    expect(calls.at(-1)!.preview).toBe(false);
    expect(res.final.run.ok).toBe(true);
  });

  it("keeps the agent's layout when it submits", async () => {
    const model = scriptedModel([call("try_layout", { doc: good }), call("submit")]);
    const res = await composeOrFallback({ model, brief, runner: stubRunner().runner, presets: PRESETS });
    expect(res).toMatchObject({ source: "agent", final: { doc: good } });
  });

  it("is deterministic and picks the least similar preset when all are similar", () => {
    const a = pickFallback(PRESETS, recent, "s1", ds.editor);
    expect(pickFallback(PRESETS, recent, "s1", ds.editor).preset.id).toBe(a.preset.id);
    const all = PRESETS.map((p, i) => recentEntry(`d${i}`, p.build(textOf(ds)), p.id));
    const forced = pickFallback(
      ["bing-numeral-cloud", "bing-month-circle"].map(preset),
      all,
      "s1",
      ds.editor,
    );
    expect(forced.similarity).toBe(1);
    // Never the last edition's arrangement while another is fresh (L21).
    const last = recentEntry("2026-11-26", preset("bing-numeral-cloud").build(ds.editor));
    for (const seed of ["a", "b", "c", "d", "e"])
      expect(arrangementOf(pickFallback(PRESETS, [last], seed, ds.editor).doc)).not.toBe("cloud@1");
    expect(DATE).toBe(ds.date);
  });
});
