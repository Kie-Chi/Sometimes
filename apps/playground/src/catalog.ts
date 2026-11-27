import {
  ARRANGEMENT_DEFS,
  BACKGROUND_DEFS,
  type CompositionInput,
  DATE_STYLE_DEFS,
  DEFAULT_BACKGROUND,
} from "@sometimes/spec";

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
    title: "field · 碎片场排法",
    items: ARRANGEMENT_DEFS.map((d) =>
      t(
        "field",
        { arrangement: d.id, params: d.example.params },
        d.example.box[0],
        d.example.box[1],
        d.label,
        0.5,
      ),
    ),
  },
  {
    title: "date",
    items: [
      ...DATE_STYLE_DEFS.map((d) =>
        t(
          "date",
          { style: d.id, params: d.example.params },
          d.example.box[0],
          d.example.box[1],
          d.label,
          0.35,
        ),
      ),
    ],
  },
  {
    title: "headline · 集句",
    items: [
      t("headline", { direction: "v", size: "m" }, 340, 640, "v · stack", 0.35),
      t(
        "headline",
        { direction: "h", size: "fit", layout: "flow", credit: "none" },
        700,
        260,
        "h · flow · fit · no credit",
      ),
    ],
  },
  {
    title: "ink · 叠写",
    items: [
      t("ink", { char: "困", layout: "overlay" }, 420, 480, "overlay"),
      t("ink", { char: "困", layout: "grid", caption: false }, 420, 420, "grid"),
    ],
  },
  {
    title: "question",
    items: [
      t("question", { text: "今年最想撤回的一句话？", style: "foot" }, 800, 80, "question foot"),
      t("question", { text: "最想撤回的话？", style: "vertical" }, 160, 520, "vertical", 0.35),
    ],
  },
  {
    title: "text · almanac · mark · shape",
    items: [
      t("text", { role: "yi", text: "早一站下车走回家", size: "s" }, 420, 80, "text yi"),
      t("text", { role: "ji", text: "深夜撤回消息", size: "s" }, 420, 80, "text ji"),
      t("text", { role: "note", text: "冷词「蘸水笔」", size: "s" }, 420, 80, "text note"),
      t("almanac", { direction: "h" }, 860, 60, "almanac h"),
      t("almanac", { direction: "v" }, 110, 600, "almanac v", 0.35),
      t("mark", { style: "rule" }, 860, 80, "mark rule"),
      t("mark", { style: "corner" }, 600, 60, "mark corner"),
      t("shape", { kind: "circle", stroke: "accent", width: 3 }, 200, 200, "shape circle"),
      t("shape", { kind: "dots", stroke: "muted", gap: 20 }, 200, 200, "shape dots"),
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
      layer: { type: "date", props: { style: "numeral@1" } } as Layer,
    })),
  },
];
