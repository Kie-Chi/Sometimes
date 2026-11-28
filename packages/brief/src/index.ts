import { fingerprint, HERO, type LintLayer, RECENT_EDITIONS, RULES } from "@sometimes/lint";
import { createRandom } from "@sometimes/seed";
import {
  ARRANGEMENTS,
  type ArrangementId,
  type Brief,
  backgroundLabel,
  brief as briefSchema,
  CANVAS,
  type CompositionInput,
  composition,
  DATE_STYLES,
  type Dataset,
  type DateStyleId,
  DEFAULT_ARRANGEMENT,
  DEFAULT_DATE_STYLE,
  DEFAULT_FONT,
  type Hero,
  LIMITS,
  REQUIRED_TYPES,
  type RecentEdition,
  resolveBox,
  SIZE_TOKENS,
  type SizeToken,
  THEMES,
} from "@sometimes/spec";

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
  const theme = "preset" in c.theme ? THEMES[c.theme.preset].label : `派生色 ${c.theme.base}`;
  const parts = [`${theme}主题`, backgroundLabel(c.background.generator)];
  for (const l of c.layers) {
    const box = resolveBox(l.box);
    const p = ("props" in l ? l.props : {}) as Record<string, unknown>;
    if (l.type === "field")
      parts.push(
        `碎片场${ARRANGEMENTS[(p.arrangement as ArrangementId | undefined) ?? DEFAULT_ARRANGEMENT].label}在${where(box)}`,
      );
    else if (l.type === "ink") parts.push(`叠写「${p.char}」${p.layout ?? "overlay"} 在${where(box)}`);
    else if (l.type === "headline")
      parts.push(`集句${p.direction === "v" ? "竖排" : "横排"} 在${where(box)}`);
    else if (l.type === "date")
      parts.push(
        `日期${DATE_STYLES[(p.style as DateStyleId | undefined) ?? DEFAULT_DATE_STYLE].label}在${where(box)}`,
      );
  }
  return parts.join("，");
}

export function recentEntry(date: string, comp: CompositionInput, preset?: string): RecentEdition {
  return {
    date,
    ...(preset ? { preset } : {}),
    fingerprint: fingerprint(lintLayers(comp)),
    summary: describeComposition(comp),
    ...used(comp),
  };
}

/** What a composition uses: hero, date style, arrangement, theme, background, fonts (defaults filled in). */
function used(comp: CompositionInput) {
  const date = comp.layers.find((l) => l.type === "date");
  const field = comp.layers.find((l) => l.type === "field");
  const p = (l: { props?: unknown } | undefined) => (l?.props ?? {}) as Record<string, unknown>;
  const fonts = new Set<string>();
  for (const l of comp.layers) {
    const f = p(l).font as string | undefined;
    if (f) fonts.add(f);
    else if (l.type === "date") fonts.add(DEFAULT_FONT.day);
    else if (l.type === "headline" || l.type === "field") fonts.add(DEFAULT_FONT.text);
  }
  const theme = "preset" in comp.theme ? comp.theme.preset : "custom";
  return {
    hero: heroOf(comp),
    ...(date ? { dateStyle: (p(date).style as string | undefined) ?? DEFAULT_DATE_STYLE } : {}),
    ...(field ? { arrangement: (p(field).arrangement as string | undefined) ?? DEFAULT_ARRANGEMENT } : {}),
    theme,
    background: comp.background.generator,
    fonts: [...fonts].sort(),
  };
}

/**
 * The page's hero besides the date, read from the composition alone (L11's thresholds): a large
 * ink, then a large headline, then a field with words over a large box; otherwise the date leads.
 */
export function heroOf(comp: CompositionInput): Hero {
  const canvas = CANVAS.w * CANVAS.h;
  const box = (l: CompositionInput["layers"][number]) => resolveBox(l.box);
  const size = (v: unknown) => (typeof v === "number" ? v : SIZE_TOKENS[v as SizeToken]);
  for (const l of comp.layers) {
    if (l.type === "ink" && Math.min(box(l)[2], box(l)[3]) >= HERO.inkSide) return "ink";
  }
  for (const l of comp.layers) {
    if (l.type === "headline" && (size((l.props as { size?: unknown }).size) ?? 0) >= HERO.headlineFs)
      return "headline";
  }
  for (const l of comp.layers) {
    if (l.type !== "field") continue;
    const [, , w, h] = box(l);
    const top = (l.props as { params?: { top?: number } }).params?.top;
    if (w * h >= HERO.fieldShare * canvas && (top === undefined || top > HERO.fieldTop)) return "field";
  }
  return "date";
}

export interface BriefOptions {
  /** House style (02 §5.1): the layout skill's guide, placeholders filled (loadSkill / SKILL). */
  guide: string;
  /** Headline chosen by the headline step; null when the edition has no sentences. */
  headline?: { text: string; src: string }[] | null;
  /** Up to 7 most recent editions, newest first. */
  recent?: RecentEdition[];
}

/** Build the composer's brief (03 §3) for an edition. Deterministic per dataset seed. */
export function buildBrief(ds: Dataset, opts: BriefOptions): Brief {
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
  const recent = (opts.recent ?? []).slice(0, RECENT_EDITIONS);
  const wordTotal = words.reduce((s, w) => s + w.count, 0);
  const share = (n: number, of: number) => (of ? Math.round((n / of) * 100) / 100 : 0);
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
    signals: {
      words: words.length,
      headShare: share(words[0]?.count ?? 0, wordTotal),
      peakShare: share(best, ds.stats.fragments),
      jieqi: a.jieqi.dayIndex === 1,
      firstOfMonth: ds.date.endsWith("-01"),
      newMoon: a.lunar.day === "初一",
      recentHeroes: recent.flatMap((e) => (e.hero ? [e.hero] : [])),
      recentDateStyles: recent.flatMap((e) => (e.dateStyle ? [e.dateStyle] : [])),
      recentArrangements: recent.flatMap((e) => (e.arrangement ? [e.arrangement] : [])),
      recentThemes: recent.flatMap((e) => (e.theme ? [e.theme] : [])),
      recentBackgrounds: recent.flatMap((e) => (e.background ? [e.background] : [])),
      recentFonts: recent.flatMap((e) => (e.fonts?.length ? [e.fonts.join("+")] : [])),
    },
    editor: ds.editor,
    recent,
    guide: {
      style: opts.guide,
      required: [...REQUIRED_TYPES, ...(sentences.length ? ["headline"] : [])],
      rules: RULES.map(([rule, label]) => `${rule} ${label}`),
      rounds: LIMITS.composeRounds,
      previews: LIMITS.previews,
    },
  });
}
