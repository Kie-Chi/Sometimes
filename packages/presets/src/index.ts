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
    name: "月亮 · 一句话",
    note: "集句为主角：大日期左上，集句一段在中部偏左；碎片场缩成右下一撮词和墨点，右上整块留白。",
    build: (t) => ({
      theme: { preset: "paper" },
      background: {
        generator: "inkflow@1",
        params: { tint: "#3a4a5c", density: 0.35, flow: 30, inkFrom: "困" },
      },
      layers: [
        { id: "mark", type: "mark", box: [72, 56, 400, 30], props: { style: "corner" } },
        { id: "date", type: "date", box: [64, 110, 620, 330], props: { style: "giant" } },
        {
          id: "head",
          type: "headline",
          box: [72, 790, 600, 280],
          props: { direction: "h", font: "kai", size: 44, layout: "stack", credit: "count" },
        },
        {
          id: "field",
          type: "field",
          box: [520, 1080, 340, 240],
          props: { variant: "mixed", mask: "blob", irregularity: 0.4, edge: "soft", dust: true, top: 8 },
        },
        {
          id: "q",
          type: "question",
          box: [72, 1392, 760, 44],
          props: { text: t.question, style: "foot", size: 24 },
        },
      ],
    }),
  },
  {
    id: "ink-overlay",
    name: "困 · 一个字",
    note: "叠写为主角：清晰的「困」在左上，日期落到右下；一小团词和墨点在左下，集句退成一行。",
    build: (t) => ({
      theme: { preset: "kraft" },
      background: { generator: "grain@1", params: { grid: 75 } },
      layers: [
        { id: "mark", type: "mark", box: [72, 56, 400, 30], props: { style: "corner" } },
        { id: "ink", type: "ink", box: [60, 130, 420, 500], props: { char: "困", layout: "overlay" } },
        { id: "date", type: "date", box: [520, 830, 340, 400], props: { style: "stack", align: "end" } },
        {
          id: "field",
          type: "field",
          box: [72, 900, 380, 300],
          props: {
            variant: "cloud",
            content: ["words", "glyphs", "micro"],
            mask: "ellipse",
            dust: true,
            top: 6,
          },
        },
        {
          id: "head",
          type: "headline",
          box: [72, 1260, 440, 100],
          props: { direction: "h", font: "kai", size: 26, layout: "flow", credit: "none" },
        },
        {
          id: "q",
          type: "question",
          box: [72, 1392, 760, 44],
          props: { text: t.question, style: "foot", size: 24 },
        },
      ],
    }),
  },
  {
    id: "ripple-cat",
    name: "涟漪 · 猫",
    note: "词为主角：中文日期竖排在右上；词排进一只偏左的猫头，四周墨点；集句一行，宜竖排在右下。",
    build: (t) => ({
      theme: { preset: "celadon" },
      background: { generator: "ripple@1", params: { center: [0.82, 0.62] } },
      layers: [
        { id: "mark", type: "mark", box: [72, 56, 400, 30], props: { style: "corner" } },
        { id: "date", type: "date", box: [600, 60, 260, 560], props: { style: "vertical", align: "end" } },
        {
          id: "field",
          type: "field",
          box: [48, 300, 540, 640],
          props: {
            variant: "mixed",
            mask: "path",
            path: CAT_PATH,
            edge: "soft",
            dust: true,
            top: 22,
            palette: "accent-top",
            font: "kai",
          },
        },
        {
          id: "head",
          type: "headline",
          box: [72, 1060, 640, 100],
          props: { direction: "h", font: "kai", size: 28, layout: "flow", credit: "none" },
        },
        {
          id: "yi",
          type: "text",
          box: [790, 900, 64, 400],
          props: { role: "yi", text: t.yi, direction: "v", size: 28 },
        },
        {
          id: "q",
          type: "question",
          box: [72, 1392, 760, 44],
          props: { text: t.question, style: "foot", size: 24 },
        },
      ],
    }),
  },
  {
    id: "night-cloud",
    name: "夜 · 月字词云",
    note: "夜版，词为主角：集句小字在左上，日期在右上；词排进「月」字，周围是星尘一样的墨点，一枚月亮在右侧。",
    build: (t) => ({
      theme: { preset: "night" },
      background: { generator: "stars@1", params: { tint: "#3b4a63" } },
      layers: [
        { id: "mark", type: "mark", box: [72, 56, 400, 30], props: { style: "corner" } },
        {
          id: "head",
          type: "headline",
          box: [72, 120, 440, 140],
          props: { direction: "h", font: "kai", size: 28, layout: "flow", credit: "none" },
        },
        { id: "date", type: "date", box: [560, 100, 300, 420], props: { style: "stack", align: "end" } },
        {
          id: "cloud",
          type: "field",
          box: [48, 540, 600, 700],
          props: {
            variant: "cloud",
            content: ["words", "glyphs", "micro"],
            mask: "glyph:月",
            dust: true,
            top: 20,
            palette: "accent-top",
          },
        },
        { id: "moon", type: "custom", box: [720, 720, 110, 110], svg: MOON_NIGHT },
        {
          id: "q",
          type: "question",
          box: [72, 1392, 760, 44],
          props: { text: t.question, style: "foot", size: 24 },
        },
      ],
    }),
  },
  {
    id: "rose-ledger",
    name: "粉 · 日期落底",
    note: "集句为主角：集句在上部，词和墨点缩在左侧中部；大日期落在右下角，上下之间一整块留白。",
    build: (t) => ({
      theme: { base: "#f4e1e1" },
      background: { generator: "plain@1" },
      layers: [
        { id: "mark", type: "mark", box: [72, 56, 400, 30], props: { style: "corner" } },
        {
          id: "head",
          type: "headline",
          box: [72, 130, 720, 300],
          props: { direction: "h", font: "kai", size: 44, layout: "flow", credit: "dots", emphasis: "first" },
        },
        {
          id: "field",
          type: "field",
          box: [72, 560, 360, 280],
          props: { variant: "mixed", mask: "ellipse", edge: "soft", dust: true, top: 8 },
        },
        { id: "date", type: "date", box: [300, 1000, 560, 300], props: { style: "giant", align: "end" } },
        {
          id: "q",
          type: "question",
          box: [72, 1392, 760, 44],
          props: { text: t.question, style: "foot", size: 24 },
        },
      ],
    }),
  },
  {
    id: "dusk-arch",
    name: "暮 · 拱门",
    note: "深色，词为主角：词和墨点排成偏左的高拱门；日期和竖排集句靠右，一枚自定义装饰压在右下。",
    build: (t) => ({
      theme: { base: "#2b1d2f", accent: "#e0a33a" },
      background: { generator: "inkflow@1", params: { density: 0.3, flow: -20 } },
      layers: [
        { id: "mark", type: "mark", box: [72, 56, 64, 64], props: { style: "seal" } },
        {
          id: "field",
          type: "field",
          box: [60, 170, 480, 1040],
          props: { variant: "mixed", mask: "arch", edge: "soft", dust: true, top: 16, font: "kai" },
        },
        { id: "date", type: "date", box: [600, 60, 264, 380], props: { style: "stack", align: "end" } },
        {
          id: "head",
          type: "headline",
          box: [740, 520, 120, 560],
          props: { direction: "v", font: "kai", size: 30, credit: "none" },
        },
        {
          id: "deco",
          type: "custom",
          box: [610, 1130, 110, 110],
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" fill="none" stroke="#e0a33a" stroke-width="2" opacity=".7"><circle cx="100" cy="100" r="88"/><circle cx="100" cy="100" r="64" stroke-dasharray="4 6"/><circle cx="100" cy="100" r="40"/><circle cx="100" cy="100" r="6" fill="#e0a33a"/></svg>',
        },
        {
          id: "q",
          type: "question",
          box: [72, 1392, 760, 44],
          props: { text: t.question, style: "foot", size: 24 },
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
