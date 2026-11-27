import type { Dataset } from "@sometimes/fixtures";
import { fingerprint, type LintLayer, RULES } from "@sometimes/lint";
import { createRandom } from "@sometimes/seed";
import {
  type Brief,
  brief as briefSchema,
  type CompositionInput,
  composition,
  LIMITS,
  REQUIRED_TYPES,
  type RecentEdition,
  resolveBox,
} from "@sometimes/spec";

/** House style given to the composer (02 §5.1). */
export const STYLE_GUIDE =
  "像一页好看的日历，留白占一半以上。每页只有三样：最大的日期（L9），一个第二主角，一行小字的明日一问（question style foot）。第二主角三选一（L11）：集句为主角——句子打动人时，集句 40–48 字号排两三行，碎片场缩成一小撮（field dust:true, top 6–10）；词为主角——词很集中时，碎片场 dust:true、top 15–25，面积约四分之一页，集句退成一行 26–30 字号；叠写为主角——很多人手写了同一个字时，ink 边长 360–480，碎片场一小撮，集句一行或竖排小字。dust 会把没显示成字的碎片画成淡墨点，每片都还在页上。不要居中对称：日期和主角偏向不同的一侧，留出一整块空白（L10：内容占画布不超过 45%，最大空白块不小于 12%）。不画分隔线和边框。宜、农历、干支、统计、小时分布、忌、冷词都是可选，一页最多加一样。黑白加一个强调色。每天换主角或换位置，和近 7 期明显不同（L7）。文字不要压在碎片场上。";

const THEME_NAME: Record<string, string> = { paper: "宣纸", kraft: "牛皮", celadon: "青瓷", night: "夜" };
const BG_NAME: Record<string, string> = {
  "plain@1": "素底",
  "inkflow@1": "墨流",
  "ripple@1": "水纹",
  "grain@1": "稿纸格",
  "stars@1": "星空",
  "recipe@1": "配方背景",
  custom: "自定义背景",
};
const where = ([x, y, w, h]: number[]) => {
  const cx = x! + w! / 2;
  const cy = y! + h! / 2;
  return `${cy < 500 ? "上" : cy < 1000 ? "中" : "下"}${cx < 340 ? "左" : cx < 560 ? "中" : "右"}`;
};

/** Resolved layers of a composition, in the shape lint and fingerprints expect. */
export function lintLayers(comp: CompositionInput): LintLayer[] {
  return composition.parse(comp).layers.map((l) => ({
    id: l.id,
    type: l.type,
    box: resolveBox(l.box),
    props: ("props" in l ? l.props : {}) as Record<string, unknown>,
  }));
}

/** One-line description of a layout, for the composer's view of recent editions. */
export function describeComposition(comp: CompositionInput): string {
  const c = composition.parse(comp);
  const theme =
    "preset" in c.theme ? (THEME_NAME[c.theme.preset] ?? c.theme.preset) : `派生色 ${c.theme.base}`;
  const parts = [`${theme}主题`, BG_NAME[c.background.generator] ?? c.background.generator];
  for (const l of c.layers) {
    const box = resolveBox(l.box);
    const p = ("props" in l ? l.props : {}) as Record<string, unknown>;
    if (l.type === "field") parts.push(`碎片场 ${p.variant ?? "mixed"}/${p.mask ?? "rect"} 在${where(box)}`);
    else if (l.type === "ink") parts.push(`叠写「${p.char}」${p.layout ?? "overlay"} 在${where(box)}`);
    else if (l.type === "headline")
      parts.push(`集句${p.direction === "v" ? "竖排" : "横排"} 在${where(box)}`);
    else if (l.type === "date") parts.push(`日期 ${p.style ?? "giant"} 在${where(box)}`);
  }
  return parts.join("，");
}

export function recentEntry(date: string, comp: CompositionInput, preset?: string): RecentEdition {
  return {
    date,
    ...(preset ? { preset } : {}),
    fingerprint: fingerprint(lintLayers(comp)),
    summary: describeComposition(comp),
  };
}

export interface BriefOptions {
  /** Headline chosen by the headline step; null when the edition has no sentences. */
  headline?: { text: string; src: string }[] | null;
  /** Up to 7 most recent editions, newest first. */
  recent?: RecentEdition[];
}

/** Build the composer's brief (03 §3) for an edition. Deterministic per dataset seed. */
export function buildBrief(ds: Dataset, opts: BriefOptions = {}): Brief {
  const r = createRandom(ds.seed).fork("brief");
  const words = [...ds.field.words].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
  const sentences = ds.fragments.filter((f) => f.type === "sentence").map((f) => f.text!);
  let peak: [number, number] = [0, 3];
  let best = -1;
  for (let h = 0; h <= 21; h++) {
    const s = ds.hours[h]! + ds.hours[h + 1]! + ds.hours[h + 2]!;
    if (s > best) [best, peak] = [s, [h, h + 3]];
  }
  const a = ds.almanac;
  const kinds = (t: string) => ds.fragments.filter((f) => f.type === t).length;
  return briefSchema.parse({
    edition: { date: ds.date, no: ds.no, seed: ds.seed },
    almanac: {
      lunar: `${a.lunar.month}${a.lunar.day}`,
      ganzhi: `${a.lunar.yearGanzhi}${a.lunar.zodiac}年`,
      jieqi: a.jieqi.current,
      jieqiDay: a.jieqi.dayIndex,
      sunrise: a.sun.rise.slice(11, 16),
      sunset: a.sun.set.slice(11, 16),
    },
    counts: {
      fragments: ds.stats.fragments,
      contributors: ds.stats.contributors,
      sites: ds.stats.sites,
      words: kinds("word"),
      sentences: kinds("sentence"),
      glyphs: kinds("glyph"),
    },
    hotWords: words.slice(0, 30).map((w) => ({ text: w.text, count: w.count, ink: w.ink ?? 0 })),
    rareWords: words
      .filter((w) => w.count === 1)
      .sort((x, y) => Number(!!y.rare) - Number(!!x.rare))
      .slice(0, 5)
      .map((w) => w.text),
    inks: ds.inks.map((i) => ({
      char: i.char,
      copies: i.count,
      people: new Set(
        ds.fragments.filter((f) => f.type === "glyph" && f.char === i.char).map((f) => f.contributor),
      ).size,
    })),
    sentences: { total: sentences.length, sample: r.shuffle([...new Set(sentences)]).slice(0, 12) },
    hours: { perHour: ds.hours, peak },
    headline: opts.headline === undefined ? ds.headline : opts.headline,
    editor: ds.editor,
    recent: (opts.recent ?? []).slice(0, 7),
    guide: {
      style: STYLE_GUIDE,
      required: [...REQUIRED_TYPES, ...(sentences.length ? ["headline"] : [])],
      rules: RULES.map(([rule, label]) => `${rule} ${label}`),
      rounds: LIMITS.composeRounds,
      previews: LIMITS.previews,
    },
  });
}
