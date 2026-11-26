import type { CompositionInput } from "@sometimes/spec";

export interface EditorText {
  question: string;
  yi: string;
  ji: string;
  rareNote: string;
}

export interface Preset {
  id: string;
  name: string;
  /** One-line design rationale, also shown to the composer as an example. */
  note: string;
  build(t: EditorText): CompositionInput;
}

/** Cat head outline in unit coordinates (used as a field mask). */
export const CAT_PATH =
  "M0.14 0.36 L0.2 0.04 L0.4 0.24 Q0.5 0.2 0.6 0.24 L0.8 0.04 L0.86 0.36 Q0.99 0.62 0.84 0.84 Q0.5 1.04 0.16 0.84 Q0.01 0.62 0.14 0.36 Z";

const MOON_NIGHT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><circle cx="80" cy="80" r="62" fill="#ece6d8" opacity=".12"/><path d="M104 22a62 62 0 1 0 34 92A52 52 0 0 1 104 22z" fill="#e0a33a" opacity=".9"/></svg>';

export const PRESETS: Preset[] = [
  {
    id: "moon-vertical",
    name: "月亮 · 竖排",
    note: "碎片场是一团不规则的墨，边缘渐隐；集句竖排落在右侧，留出大片空白。",
    build: (t) => ({
      theme: { preset: "paper" },
      background: {
        generator: "inkflow@1",
        params: { tint: "#3a4a5c", density: 0.6, flow: 30, inkFrom: "困" },
      },
      layers: [
        { id: "mark", type: "mark", box: [36, 36, 828, 44], props: { style: "rule" } },
        { id: "date", type: "date", box: [36, 110, 470, 300], props: { style: "giant" } },
        { id: "alm", type: "almanac", box: [796, 110, 68, 680], props: { direction: "v" } },
        {
          id: "head",
          type: "headline",
          box: [490, 450, 300, 640],
          props: { direction: "v", font: "kai", size: "l" },
        },
        {
          id: "field",
          type: "field",
          box: [36, 450, 440, 760],
          props: {
            variant: "mixed",
            mask: "blob",
            irregularity: 0.45,
            edge: "soft",
            density: 0.75,
            flow: 30,
          },
        },
        { id: "yi", type: "text", box: [520, 1110, 344, 46], props: { role: "yi", text: t.yi, size: "s" } },
        { id: "ji", type: "text", box: [520, 1166, 344, 46], props: { role: "ji", text: t.ji, size: "s" } },
        { id: "q", type: "question", box: [36, 1300, 828, 170], props: { text: t.question } },
      ],
    }),
  },
  {
    id: "ink-overlay",
    name: "困 · 叠写",
    note: "最多人写的字叠成主角，右侧是原迹方阵；碎片场退成底部长卷；牛皮纸加稿纸格。",
    build: (t) => ({
      theme: { preset: "kraft" },
      background: { generator: "grain@1", params: { grid: 75 } },
      layers: [
        { id: "date", type: "date", box: [36, 40, 560, 200], props: { style: "stack" } },
        { id: "mark", type: "mark", box: [780, 40, 84, 84], props: { style: "seal" } },
        { id: "ink", type: "ink", box: [90, 250, 480, 560], props: { char: "困", layout: "overlay" } },
        {
          id: "grid",
          type: "ink",
          box: [610, 300, 254, 460],
          props: { char: "困", layout: "grid", caption: false, opacity: 0.75 },
        },
        {
          id: "head",
          type: "headline",
          box: [36, 840, 828, 240],
          props: {
            direction: "h",
            font: "serif",
            size: "fit",
            layout: "flow",
            credit: "dots",
            emphasis: "last",
          },
        },
        {
          id: "field",
          type: "field",
          box: [36, 1100, 828, 180],
          props: {
            variant: "cloud",
            content: ["words", "glyphs", "micro"],
            density: 0.9,
            angles: [0],
            palette: "accent-top",
            inkMode: "off",
            glyphSize: 0.8,
          },
        },
        { id: "alm", type: "almanac", box: [36, 1290, 828, 36], props: { direction: "h" } },
        { id: "q", type: "question", box: [36, 1336, 828, 140], props: { text: t.question, stats: false } },
      ],
    }),
  },
  {
    id: "ripple-cat",
    name: "涟漪 · 猫",
    note: "水纹记录每小时的热度；碎片场是一只猫头的轮廓，边缘参差，字体混排；右栏是热度条和正字计数。",
    build: (t) => ({
      theme: { preset: "celadon" },
      background: { generator: "ripple@1", params: { center: [0.82, 0.62] } },
      layers: [
        {
          id: "head",
          type: "headline",
          box: [36, 60, 720, 330],
          props: { direction: "h", font: "kai", size: "fit", layout: "scatter" },
        },
        { id: "date", type: "date", box: [800, 48, 64, 560], props: { style: "vertical", size: "m" } },
        {
          id: "field",
          type: "field",
          box: [36, 420, 560, 800],
          props: {
            variant: "mixed",
            mask: "path",
            path: CAT_PATH,
            edge: "ragged",
            density: 0.8,
            flow: -40,
            palette: "accent-top",
            font: "mixed",
            angles: [-20, 0, 0, 20],
          },
        },
        { id: "hours", type: "hours", box: [620, 420, 170, 190], props: { style: "bars" } },
        {
          id: "stat",
          type: "stat",
          box: [620, 630, 250, 150],
          props: { which: "sites", style: "tally", size: "m" },
        },
        {
          id: "yi",
          type: "text",
          box: [620, 820, 250, 46],
          props: { role: "yi", text: t.yi.slice(0, 5), size: "s", badge: "square" },
        },
        {
          id: "ji",
          type: "text",
          box: [620, 876, 250, 46],
          props: { role: "ji", text: t.ji, size: "s", badge: "square" },
        },
        { id: "alm", type: "almanac", box: [620, 950, 250, 190], props: { direction: "h", style: "boxed" } },
        { id: "mark", type: "mark", box: [36, 1236, 600, 36], props: { style: "corner" } },
        {
          id: "q",
          type: "question",
          box: [36, 1300, 828, 170],
          props: { text: t.question, style: "card", stats: false },
        },
      ],
    }),
  },
  {
    id: "night-cloud",
    name: "夜 · 词云月亮",
    note: "夜版：经典词云排进「月」字，粗细反差；手写字像星星散落在下方；日期套在圆环里。",
    build: (t) => ({
      theme: { preset: "night" },
      background: { generator: "stars@1", params: { tint: "#3b4a63" } },
      layers: [
        { id: "mark", type: "mark", box: [804, 36, 60, 520], props: { style: "spine" } },
        { id: "date", type: "date", box: [36, 40, 250, 250], props: { style: "ring", numerals: "cn" } },
        {
          id: "head",
          type: "headline",
          box: [320, 60, 450, 240],
          props: { direction: "h", font: "kai", size: "fit", credit: "dots", emphasis: "first" },
        },
        {
          id: "cloud",
          type: "field",
          box: [60, 330, 720, 720],
          props: {
            variant: "cloud",
            content: ["words", "micro"],
            mask: "glyph:月",
            density: 0.95,
            palette: "accent-top",
            weight: "contrast",
          },
        },
        { id: "moon", type: "custom", box: [690, 600, 150, 150], svg: MOON_NIGHT },
        { id: "stars", type: "field", box: [36, 1060, 520, 230], props: { variant: "scatter" } },
        { id: "hours", type: "hours", box: [600, 1060, 264, 230], props: { style: "ring" } },
        { id: "q", type: "question", box: [36, 1310, 828, 160], props: { text: t.question, size: "m" } },
      ],
    }),
  },
  {
    id: "rose-ledger",
    name: "粉 · 横排两场",
    note: "派生主题（单一基色）；词云和手写字分成左右两个碎片场；集句横排通栏，下方是年历、热度折线和明日一问。",
    build: (t) => ({
      theme: { base: "#f4e1e1" },
      background: { generator: "plain@1" },
      layers: [
        { id: "mark", type: "mark", box: [36, 36, 828, 40], props: { style: "corner" } },
        { id: "date", type: "date", box: [36, 90, 560, 260], props: { style: "giant", numerals: "cn" } },
        { id: "stat", type: "stat", box: [620, 130, 244, 150], props: { which: "contributors", size: "l" } },
        {
          id: "head",
          type: "headline",
          box: [36, 380, 828, 200],
          props: {
            direction: "h",
            font: "kai",
            size: "fit",
            layout: "flow",
            credit: "dots",
            emphasis: "first",
          },
        },
        {
          id: "words",
          type: "field",
          box: [36, 610, 520, 560],
          props: {
            variant: "cloud",
            content: ["words", "micro"],
            mask: "ellipse",
            palette: "accent-top",
            angles: [0, 0, 90],
          },
        },
        { id: "glyphs", type: "field", box: [580, 610, 284, 560], props: { variant: "scatter", tilt: 10 } },
        { id: "alm", type: "almanac", box: [36, 1190, 520, 130], props: { direction: "h", style: "boxed" } },
        { id: "hours", type: "hours", box: [580, 1190, 284, 130], props: { style: "line" } },
        { id: "q", type: "question", box: [36, 1340, 828, 136], props: { text: t.question, stats: false } },
      ],
    }),
  },
  {
    id: "dusk-arch",
    name: "暮 · 拱门",
    note: "深色派生主题配墨流背景；碎片场是一扇拱门，边缘渐隐；右栏竖排集句、宜忌和一枚自定义装饰。",
    build: (t) => ({
      theme: { base: "#2b1d2f", accent: "#e0a33a" },
      background: { generator: "inkflow@1", params: { density: 0.5, flow: -20 } },
      layers: [
        { id: "date", type: "date", box: [36, 40, 600, 200], props: { style: "stack" } },
        { id: "mark", type: "mark", box: [780, 40, 84, 84], props: { style: "seal" } },
        {
          id: "field",
          type: "field",
          box: [36, 270, 560, 940],
          props: { variant: "mixed", mask: "arch", edge: "soft", density: 0.8, font: "kai" },
        },
        {
          id: "head",
          type: "headline",
          box: [620, 270, 244, 600],
          props: { direction: "v", font: "kai", size: "m" },
        },
        {
          id: "deco",
          type: "custom",
          box: [654, 900, 176, 176],
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" fill="none" stroke="#e0a33a" stroke-width="2" opacity=".7"><circle cx="100" cy="100" r="88"/><circle cx="100" cy="100" r="64" stroke-dasharray="4 6"/><circle cx="100" cy="100" r="40"/><circle cx="100" cy="100" r="6" fill="#e0a33a"/></svg>',
        },
        {
          id: "yi",
          type: "text",
          box: [620, 1100, 244, 46],
          props: { role: "yi", text: t.yi.slice(0, 6), size: "s" },
        },
        { id: "ji", type: "text", box: [620, 1156, 244, 46], props: { role: "ji", text: t.ji, size: "s" } },
        {
          id: "q",
          type: "question",
          box: [36, 1250, 828, 200],
          props: { text: t.question, style: "card", stats: false },
        },
      ],
    }),
  },
];

/** A deliberately failing first round of "moon-vertical", used to demonstrate lint feedback. */
export const FAILING_ROUND: Preset = {
  id: "moon-round-1",
  name: "月亮 · 第 1 轮（未通过）",
  note: "集句压到日期上并且旋转过大、宜落在碎片场上、短句越界且字号过小。",
  build: (t) => {
    const c = PRESETS[0]!.build(t);
    return {
      ...c,
      layers: [
        ...c.layers.map((l) =>
          l.id === "head"
            ? {
                ...l,
                box: [420, 300, 260, 640] as [number, number, number, number],
                props: { ...l.props, rotate: 14 },
              }
            : l.id === "yi"
              ? { ...l, box: [140, 980, 330, 46] as [number, number, number, number] }
              : l,
        ),
        {
          id: "rare",
          type: "text",
          box: [640, 1224, 300, 40],
          props: { role: "note", text: "冷词「蘸水笔」", size: 20 },
        },
      ],
    } as CompositionInput;
  },
};

/** A preset promoted from a published edition (pnpm preset:promote), stored as JSON in presets/library. */
export interface PresetTemplate {
  id: string;
  name: string;
  note: string;
  /** Edition the layout came from. */
  from: string;
  /** The layout with the day's editor text replaced by {{question}}, {{yi}}, {{ji}} and {{rareNote}}. */
  doc: CompositionInput;
}

const SLOT: Record<string, keyof EditorText> = { yi: "yi", ji: "ji", note: "rareNote" };

/** Strip the day's text from an edition's layout so it can be reused as a preset (02 §5.2). */
export function templateFrom(doc: CompositionInput, meta: Omit<PresetTemplate, "doc">): PresetTemplate {
  const layers = doc.layers.flatMap((l) => {
    const props = { ...(("props" in l ? l.props : {}) as Record<string, unknown>) };
    if (l.type === "question") props.text = "{{question}}";
    else if (l.type === "text") {
      const slot = SLOT[props.role as string];
      if (!slot) return []; // free labels are the day's words; drop them
      props.text = `{{${slot}}}`;
    } else if (l.type === "stat") delete props.label;
    return [{ ...l, props }];
  });
  return { ...meta, doc: { ...doc, layers } as CompositionInput };
}

/** A preset that fills a template with the day's editor text. */
export function fromTemplate(t: PresetTemplate): Preset {
  const body = JSON.stringify(t.doc);
  return {
    id: t.id,
    name: t.name,
    note: t.note,
    build: (text) =>
      JSON.parse(
        body.replace(/\{\{(question|yi|ji|rareNote)\}\}/g, (_, k: keyof EditorText) =>
          JSON.stringify(text[k]).slice(1, -1),
        ),
      ) as CompositionInput,
  };
}
