import { describe, expect, it } from "vitest";
import {
  BACKGROUND_DEFS,
  composition,
  DEFAULT_FONT,
  encodedStrokes,
  FONT_DEFS,
  FONT_ROLES,
  FONTS,
  fieldData,
  inkFile,
  listComponents,
  pageSpec,
  resolveBox,
  specLayer,
  themeInput,
} from "./index";

const A = {
  theme: { preset: "paper" },
  background: { generator: "inkflow@1", params: { tint: "#3a4a5c", density: 0.6, flow: 30, inkFrom: "困" } },
  layers: [
    { id: "mark", type: "mark", box: [36, 36, 828, 44], props: { style: "rule" } },
    { id: "date", type: "date", box: { grid: [1, 4, 15, 10] }, props: { style: "numeral@1" } },
    { id: "alm", type: "almanac", box: [800, 110, 64, 620], props: { direction: "v" } },
    {
      id: "head",
      type: "headline",
      box: [490, 450, 300, 640],
      props: { direction: "v", font: "kai@1", size: "fit" },
    },
    {
      id: "field",
      type: "field",
      box: [36, 450, 440, 760],
      props: { arrangement: "arch@1" },
    },
    {
      id: "yi",
      type: "text",
      box: [520, 1110, 344, 46],
      props: { role: "yi", text: "早一站下车走回家", size: "s" },
    },
    { id: "moon", type: "custom", box: [640, 1030, 160, 160], svg: "<svg/>" },
    {
      id: "q",
      type: "question",
      box: [36, 1300, 828, 170],
      props: { text: "明天想听你说：今年最想撤回的一句话？" },
    },
  ],
};

const withLayer = (layer: unknown) => ({ ...A, layers: [...A.layers, layer] });

describe("composition", () => {
  it("accepts a valid composition with grid boxes, fit sizes and custom svg", () => {
    const c = composition.parse(A);
    expect(c.layers).toHaveLength(8);
    expect(resolveBox(c.layers[1]!.box)).toEqual([30, 120, 450, 300]);
  });

  it.each([
    ["unknown type", { id: "x", type: "video", box: [0, 0, 1, 1], props: {} }],
    [
      "question over 24 chars",
      { id: "x", type: "question", box: [0, 0, 9, 9], props: { text: "一".repeat(25) } },
    ],
    [
      "note over 16 chars",
      { id: "x", type: "text", box: [0, 0, 9, 9], props: { role: "note", text: "一".repeat(17) } },
    ],
    [
      "font size below 20",
      { id: "x", type: "text", box: [0, 0, 9, 9], props: { role: "yi", text: "好", size: 14 } },
    ],
    [
      "multi-char glyph",
      {
        id: "x",
        type: "field",
        box: [0, 0, 9, 9],
        props: { arrangement: "glyph@1", params: { char: "月亮" } },
      },
    ],
    [
      "param of another arrangement",
      { id: "x", type: "field", box: [0, 0, 9, 9], props: { arrangement: "cloud@1", params: { cols: 3 } } },
    ],
    ["unknown arrangement", { id: "x", type: "field", box: [0, 0, 9, 9], props: { arrangement: "blob@1" } }],
    [
      "param of another date style",
      { id: "x", type: "date", box: [0, 0, 9, 9], props: { style: "month@1", params: { weight: "bold" } } },
    ],
    ["removed component", { id: "x", type: "stat", box: [0, 0, 9, 9], props: { which: "sites" } }],
    [
      "non-theme color",
      { id: "x", type: "shape", box: [0, 0, 9, 9], props: { kind: "rect", stroke: "#ff0000" } },
    ],
    ["oversized custom svg", { id: "x", type: "custom", box: [0, 0, 9, 9], svg: "x".repeat(16 * 1024 + 1) }],
    ["uppercase id", { id: "Head", type: "mark", box: [0, 0, 9, 9] }],
    ["zero-width box", { id: "x", type: "mark", box: [0, 0, 0, 9] }],
  ])("rejects %s", (_, layer) => {
    expect(composition.safeParse(withLayer(layer)).success).toBe(false);
  });

  it("rejects unknown background params and mixed theme inputs", () => {
    expect(
      composition.safeParse({ ...A, background: { generator: "ripple@1", params: { hue: 3 } } }).success,
    ).toBe(false);
    expect(themeInput.safeParse({ preset: "paper", base: "#112233" }).success).toBe(false);
    expect(themeInput.safeParse({ base: "#112233" }).success).toBe(true);
    expect(themeInput.safeParse({ preset: "sepia" }).success).toBe(false);
  });

  it("does not accept fit sizes, grid boxes or svg in published specs", () => {
    const ok = { id: "h", type: "headline", box: [0, 0, 9, 9], props: { size: 64 } };
    expect(specLayer.safeParse(ok).success).toBe(true);
    expect(specLayer.safeParse({ ...ok, props: { size: "fit" } }).success).toBe(false);
    expect(specLayer.safeParse({ ...ok, box: { grid: [0, 0, 1, 1] } }).success).toBe(false);
    expect(specLayer.safeParse({ id: "c", type: "custom", box: [0, 0, 9, 9], svg: "<svg/>" }).success).toBe(
      false,
    );
    expect(specLayer.safeParse({ id: "f", type: "field", box: [0, 0, 9, 9], props: {} }).success).toBe(false);
  });
});

describe("page spec", () => {
  const spec = {
    specVersion: "2.0",
    edition: { space: "public", date: "2026-11-27", no: 331, revision: 1, state: "published" },
    almanac: {
      weekday: 5,
      lunar: { yearGanzhi: "丙午", zodiac: "马", month: "十月", day: "十九" },
      jieqi: { current: "小雪", dayIndex: 6 },
      sun: { rise: "2026-11-27T07:13:00+08:00", set: "2026-11-27T16:53:00+08:00", place: "北京" },
    },
    canvas: { w: 900, h: 1500 },
    theme: { preset: "paper", paper: "#f3efe6", ink: "#1b1b1b", accent: "#c8402a", muted: "#6b655c" },
    background: { generator: "grain@1", params: { grid: 75 } },
    collected: {
      headline: {
        pieces: [
          { text: "下班路上看见月亮", src: "frg_A1" },
          { text: "风很冷", src: "frg_B7" },
        ],
      },
      inks: [{ char: "困", count: 37, strokes: "inks/56F0.json" }],
    },
    layers: [
      { id: "mark", type: "mark", box: [36, 36, 828, 36] },
      {
        id: "field",
        type: "field",
        box: [36, 430, 500, 760],
        props: { arrangement: "cloud@1" },
        data: "field/field.json",
      },
      { id: "moon", type: "custom", box: [640, 1030, 160, 160], src: "custom/moon.webp" },
    ],
    excerpt: { char: "困", headline: "下班路上看见月亮" },
    stats: { fragments: 1284, contributors: 611, sites: 17 },
    links: {
      self: "https://cdn.example.cn/editions/2026-11-27/r1/spec.json",
      png: { story: "story.png", og: "og.png", readme: "readme.png" },
      prev: "2026-11-26",
      next: null,
    },
  };

  it("parses the documented example", () => {
    expect(pageSpec.parse(spec).layers[0]!.props).toEqual({});
  });

  it("rejects headlines longer than 40 characters and future major versions", () => {
    const long = { pieces: [{ text: "一".repeat(41), src: "a" }] };
    expect(pageSpec.safeParse({ ...spec, collected: { ...spec.collected, headline: long } }).success).toBe(
      false,
    );
    expect(pageSpec.safeParse({ ...spec, specVersion: "3.0" }).success).toBe(false);
  });
});

describe("field data and strokes", () => {
  it("parses field.json items", () => {
    const d = fieldData.parse({
      box: [500, 760],
      seed: "a3f9",
      items: [
        { k: "word", t: "困", x: 210, y: 300, size: 120, ink: { char: "困", count: 38 }, n: 38 },
        { k: "dust", p: [12, 40, 80, 10], src: ["frg_A1", "frg_A2 frg_A3"], r: 4 },
        { k: "axis", y: 400, x0: 0, x1: 500, ticks: [{ x: 0, t: "0" }] },
      ],
    });
    expect(d.items[0]).toMatchObject({ op: 1 });
  });

  it("validates strokes@1 shape", () => {
    expect(encodedStrokes.safeParse([[10, 20, 0, 128, 1, 1, 16, 0]]).success).toBe(true);
    expect(encodedStrokes.safeParse([[10, 20, 0]]).success).toBe(false);
    expect(encodedStrokes.safeParse([[1.5, 2, 0, 128]]).success).toBe(false);
    expect(inkFile.safeParse({ char: "困困", count: 1, items: [[[0, 0, 0, 0]]] }).success).toBe(false);
  });
});

describe("fonts", () => {
  it("registers only open, pinned fonts and covers every role", () => {
    for (const f of FONT_DEFS) {
      expect(f.id).toMatch(/^[a-z]+@\d+$/);
      expect(f.license).toBe("OFL-1.1");
      expect(f.source.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(f.source.url).toMatch(/^https:\/\//);
      expect(f.roles.length).toBeGreaterThan(0);
    }
    for (const role of FONT_ROLES) expect(FONTS[DEFAULT_FONT[role]].roles).toContain(role);
    // Fallbacks go unquoted into style attributes: a word starting with a digit ("Bodoni 72")
    // would void the whole font-family and silently draw the inherited font instead.
    for (const f of FONT_DEFS)
      for (const name of f.fallback.split(","))
        expect(name.trim()).toMatch(/^[A-Za-z][\w-]*( [A-Za-z][\w-]*)*$/);
    expect(Object.keys(listComponents().fonts)).toEqual(FONT_DEFS.map((f) => f.id));
  });

  it("accepts registered font ids only", () => {
    const font = (f: string) =>
      withLayer({
        id: "x",
        type: "text",
        box: [72, 72, 200, 40],
        props: { role: "note", text: "好", font: f },
      });
    expect(composition.safeParse(font("kai@1")).success).toBe(true);
    expect(composition.safeParse(font("kai")).success).toBe(false);
  });
});

describe("listComponents", () => {
  it("lists every registered background with its purpose and params", () => {
    const { backgrounds } = listComponents();
    expect(Object.keys(backgrounds)).toEqual(BACKGROUND_DEFS.map((d) => d.id));
    for (const b of Object.values(backgrounds)) {
      expect(b.purpose.length).toBeGreaterThan(0);
      expect(b.params).toHaveProperty("type", "object");
    }
  });

  it("exposes every component with a JSON schema", () => {
    const cat = listComponents();
    expect(cat.components.map((c) => c.type)).toEqual([
      "mark",
      "date",
      "almanac",
      "headline",
      "field",
      "ink",
      "text",
      "shape",
      "custom",
      "question",
    ]);
    const field = cat.components.find((c) => c.type === "field")!;
    expect(JSON.stringify(field.props)).toContain("arch");
    expect(() => JSON.stringify(cat)).not.toThrow();
  });
});
