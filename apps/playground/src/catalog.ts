/** Cat head outline in unit coordinates, to demo the path mask. */
const CAT_PATH =
  "M0.14 0.36 L0.2 0.04 L0.4 0.24 Q0.5 0.2 0.6 0.24 L0.8 0.04 L0.86 0.36 Q0.99 0.62 0.84 0.84 Q0.5 1.04 0.16 0.84 Q0.01 0.62 0.14 0.36 Z";

import { BACKGROUND_DEFS, type CompositionInput, DEFAULT_BACKGROUND } from "@sometimes/spec";

type Layer = Omit<CompositionInput["layers"][number], "id" | "box">;
interface Item {
  label: string;
  layer: Layer;
  w: number;
  h: number;
  scale?: number;
  theme?: CompositionInput["theme"];
  background?: CompositionInput["background"];
}

const field = (label: string, props: Record<string, unknown>): Item => ({
  label,
  w: 420,
  h: 420,
  layer: { type: "field", props } as Layer,
});
const t = (
  type: string,
  props: Record<string, unknown>,
  w: number,
  h: number,
  label: string,
  scale?: number,
): Item => ({
  label,
  w,
  h,
  layer: { type, props } as Layer,
  ...(scale ? { scale } : {}),
});

/** Every component and its main style options, rendered with 300 fragments of demo data. */
export const CATALOG: { title: string; items: Item[] }[] = [
  {
    title: "field · 碎片场（词云是 cloud 变体）",
    items: [
      field("cloud", { variant: "cloud" }),
      field("mixed · blob soft", { variant: "mixed", mask: "blob", irregularity: 0.5, edge: "soft" }),
      field("scatter", { variant: "scatter", tilt: 12 }),
      field("circle · accent-top", { variant: "cloud", mask: "circle", palette: "accent-top" }),
      field("diamond · angles 0/90", { variant: "cloud", mask: "diamond", angles: [0, 90] }),
      field("arch · kai", { variant: "cloud", mask: "arch", font: "kai" }),
      field("glyph:月 · contrast", { variant: "cloud", mask: "glyph:月", weight: "contrast", density: 0.95 }),
      field("path 猫 · ragged · mixed", {
        variant: "mixed",
        mask: "path",
        path: CAT_PATH,
        edge: "ragged",
        font: "mixed",
      }),
      field("ellipse · loose · muted", {
        variant: "cloud",
        mask: "ellipse",
        packing: "loose",
        palette: "muted",
      }),
      field("sizeRange 10–40 · log", { variant: "cloud", sizeRange: [10, 40], scale: "log" }),
      field("inkMode off", { variant: "cloud", inkMode: "off", mask: "circle" }),
      field("micro only · flow 60", { variant: "mixed", content: ["micro"], flow: 60 }),
    ],
  },
  {
    title: "date",
    items: [
      t("date", { style: "giant" }, 600, 300, "giant"),
      t("date", { style: "giant", numerals: "cn" }, 600, 300, "giant · cn"),
      t("date", { style: "stack" }, 600, 220, "stack"),
      t("date", { style: "vertical", size: "m" }, 120, 560, "vertical", 0.35),
      t("date", { style: "ring" }, 300, 300, "ring"),
    ],
  },
  {
    title: "headline · 集句",
    items: [
      t("headline", { direction: "v", size: "m" }, 340, 640, "v · stack", 0.35),
      t(
        "headline",
        { direction: "h", size: "fit", layout: "flow", credit: "dots", emphasis: "last" },
        700,
        260,
        "h · flow · fit · dots",
      ),
      t("headline", { direction: "h", size: "fit", layout: "scatter" }, 700, 330, "h · scatter"),
    ],
  },
  {
    title: "ink · 叠写",
    items: [
      t("ink", { char: "困", layout: "overlay" }, 420, 480, "overlay"),
      t("ink", { char: "困", layout: "fan" }, 420, 480, "fan"),
      t("ink", { char: "困", layout: "grid", caption: false }, 420, 420, "grid"),
    ],
  },
  {
    title: "question · stat · hours",
    items: [
      t("question", { text: "今年最想撤回的一句话？", style: "bar" }, 800, 180, "question bar"),
      t("question", { text: "今年最想撤回的一句话？", style: "card", stats: false }, 800, 170, "card"),
      t("question", { text: "今年最想撤回的一句话？", style: "stamp" }, 600, 170, "stamp"),
      t("question", { text: "最想撤回的话？", style: "vertical" }, 160, 520, "vertical", 0.35),
      t("stat", { which: "fragments", size: "l" }, 400, 160, "stat"),
      t("stat", { which: "sites", style: "tally", size: "m" }, 300, 150, "stat tally"),
      t("hours", { style: "bars" }, 420, 200, "hours bars"),
      t("hours", { style: "line" }, 420, 200, "hours line"),
      t("hours", { style: "ring" }, 260, 290, "hours ring"),
    ],
  },
  {
    title: "text · almanac · mark · shape",
    items: [
      t("text", { role: "yi", text: "早一站下车走回家", size: "s" }, 420, 80, "text yi"),
      t("text", { role: "ji", text: "深夜撤回消息", size: "s", badge: "square" }, 420, 80, "text ji square"),
      t("text", { role: "note", text: "冷词「蘸水笔」", size: "s" }, 420, 80, "text note"),
      t("almanac", { direction: "h" }, 860, 60, "almanac h"),
      t("almanac", { direction: "v" }, 110, 600, "almanac v", 0.35),
      t("almanac", { direction: "h", style: "boxed" }, 300, 200, "almanac boxed"),
      t("mark", { style: "rule" }, 860, 80, "mark rule"),
      t("mark", { style: "seal" }, 120, 120, "mark seal"),
      t("mark", { style: "corner" }, 600, 60, "mark corner"),
      t("shape", { kind: "circle", stroke: "accent", width: 3 }, 200, 200, "shape circle"),
      t("shape", { kind: "dots", stroke: "muted", gap: 20 }, 200, 200, "shape dots"),
      t("shape", { kind: "line", dash: [8, 6] }, 300, 60, "shape line dash"),
    ],
  },
  {
    title: "主题 · 背景",
    // Every registered background with its example theme, plus two derived themes.
    items: (
      [
        ...BACKGROUND_DEFS.map((d) => [
          { preset: d.example.theme },
          { generator: d.id, params: d.example.params },
          `${d.example.theme} · ${d.id}`,
        ]),
        [{ base: "#dfe8f0", accent: "#1f6fd1" }, DEFAULT_BACKGROUND, "派生 base #dfe8f0"],
        [{ base: "#2b1d2f" }, DEFAULT_BACKGROUND, "派生 base #2b1d2f"],
      ] as [CompositionInput["theme"], CompositionInput["background"], string][]
    ).map(([theme, background, label]) => ({
      label,
      w: 400,
      h: 400,
      theme,
      background,
      layer: { type: "date", props: { style: "ring" } } as Layer,
    })),
  },
];
