/// <reference types="node" />
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { canvasRasterizer } from "@sometimes/field";
import { makeDataset, SCALES } from "@sometimes/fixtures";
import { goldenCheck } from "@sometimes/fixtures/golden";
import { PRESETS } from "@sometimes/presets/bundled";
import {
  DATE_STYLE_DEFS,
  DATE_STYLES,
  type DateStyleId,
  DEFAULT_FONT,
  FONTS,
  type FontRole,
} from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { RENDERERS } from "./components";
import { assemble } from "./index";

const raster = canvasRasterizer(createCanvas, "PingFang SC, Songti SC, sans-serif");
const font = (_: unknown, role: FontRole) => FONTS[DEFAULT_FONT[role]].fallback;

/** A preset with its date layer swapped for a style's example, assembled at `n` fragments. */
function withStyle(id: DateStyleId, n = 300) {
  const d = DATE_STYLE_DEFS.find((x) => x.id === id)!;
  const ds = makeDataset(n);
  // A fixed page around the date (theme and fonts are part of the drawing).
  const doc = PRESETS.find((p) => p.id === "bing-glyph-day")!.build(ds.editor);
  const [w, h] = d.example.box;
  const layers = doc.layers.map((l) =>
    l.type === "date"
      ? {
          ...l,
          box: [72, 120, w, h] as [number, number, number, number],
          props: { style: id, params: d.example.params },
        }
      : l,
  );
  return { ds, a: assemble({ ...doc, layers } as never, ds, { raster, font }) };
}

function markup(id: DateStyleId, n = 300) {
  const { a } = withStyle(id, n);
  const l = a.input.layers.find((x) => x.type === "date")!;
  return RENDERERS.date!(l, { theme: a.input.theme, data: a.input.data, uid: "g", font });
}

describe("date styles", () => {
  it("draw as recorded in date-golden.json (frozen ones locked)", () => {
    const entries = DATE_STYLE_DEFS.map((d) => ({
      id: d.id,
      frozen: (d as { frozen?: boolean }).frozen,
      hash: createHash("sha256").update(markup(d.id)).digest("hex").slice(0, 16),
    }));
    expect(goldenCheck(resolve(import.meta.dirname, "date-golden.json"), entries)).toEqual([]);
  });

  it.each(DATE_STYLE_DEFS.map((d) => [d.id, d] as const))(
    "%s is deterministic and marks its hero",
    (id, d) => {
      const m = markup(id);
      expect(markup(id)).toBe(m);
      if (d.hero === "figure") expect(m).toMatch(/data-fig="\d+"/);
    },
  );

  it("yicut@1 cuts a hole through the day with the line of 宜 it is given", () => {
    expect(DATE_STYLES["yicut@1"].params.safeParse({}).success).toBe(false);
    const m = markup("yicut@1");
    expect(m).toMatch(/<mask id="g-date-cut"/);
    expect(m).toContain('mask="url(#g-date-cut)"');
    expect(m).toContain("早一站下车走回家");
  });

  it("monthname@1 prints the month in English over a two-digit day", () => {
    const { a } = withStyle("monthname@1");
    const l = a.input.layers.find((x) => x.type === "date")!;
    const data = { ...a.input.data, date: { ...a.input.data.date, month: 12, day: 9 } };
    const m = RENDERERS.date!(l, { theme: a.input.theme, data, uid: "g", font });
    expect(m).toContain("(DECEMBER)");
    expect(m).toMatch(/>09<\/text>/);
  });

  it("numeral@1 info flank tags the month and weekday and flanks the day with the lunar date", () => {
    const { a } = withStyle("numeral@1");
    const l = a.input.layers.find((x) => x.type === "date")!;
    const m = RENDERERS.date!(
      { ...l, props: { ...l.props, params: { info: "flank" } } },
      {
        theme: a.input.theme,
        data: a.input.data,
        uid: "g",
        font,
      },
    );
    const { date, almanac } = a.input.data;
    expect(m).toMatch(/data-fig="\d+"/);
    expect(m.match(/border-radius:99px/g)).toHaveLength(2);
    expect(m).toContain(`>${date.monthCn}<`);
    expect(m).toContain(`>${date.weekdayCn}<`);
    expect(m).toContain(`农历　${almanac.lunar.month}${almanac.lunar.day}`);
    expect(m).toContain(`${almanac.lunar.yearGanzhi}${almanac.lunar.zodiac}年`);
    expect(m.match(/writing-mode:vertical-rl/g)).toHaveLength(2);
  });

  it.each(SCALES)("dots@1 gives every contributor a dot inside the day at %i", (n) => {
    const { ds, a } = withStyle("dots@1", n);
    const prep = a.input.layers.find((x) => x.type === "date")!.date!;
    const placed = new Set(prep.srcs!.flatMap((s) => s.split(" ")));
    expect(ds.fragments.every((f) => placed.has(f.id))).toBe(true);
    expect(prep.p!.length / 2).toBe(Math.min(new Set(ds.fragments.map((f) => f.contributor)).size, 1500));
    expect(a.coverage.uncoveredContributors).toEqual([]);
  });
});
