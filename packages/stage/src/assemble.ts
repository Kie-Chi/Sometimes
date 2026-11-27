import { resolveTheme } from "@sometimes/backgrounds";
import { layoutField, type Measure, type Placement, type Rasterizer } from "@sometimes/field";
import { createRandom } from "@sometimes/seed";
import type { Dataset } from "@sometimes/spec";
import {
  type Background,
  CANVAS,
  type CompositionInput,
  composition,
  type DateStyleId,
  DEFAULT_DATE_STYLE,
  DEFAULT_FONT,
  FONT_IDS,
  FONTS,
  type FontId,
  type FontRole,
  resolveBox,
  SPEC_VERSION,
} from "@sometimes/spec";
import { sampleInk } from "@sometimes/strokes";
import { DATE_DRAWERS, type DateDrawer } from "./date-styles";
import type { FontSources } from "./fonts";
import type { InkData, StageData, StageInput, StageLayer } from "./types";

/** Top words handed to date styles drawn from words. */
const DATE_WORDS = 40;
const isFontId = (v: unknown): v is FontId => (FONT_IDS as readonly unknown[]).includes(v);

/** Copies drawn in one overlay; denser overlays are sampled by seed. */
export const MAX_INK_COPIES = 60;

export interface Coverage {
  /** Content kinds that exist today but no layer carries (a field carries every kind). */
  missingKinds: ("words" | "glyphs" | "sentences")[];
  /** Handwritten characters without any carrier (no glyph field and no ink layer for them). */
  lostChars: string[];
  contributors: number;
  uncoveredContributors: string[];
}

export interface Assembled {
  input: StageInput;
  placements: (Placement & { layer: string })[];
  coverage: Coverage;
}

export interface AssembleOptions {
  raster?: Rasterizer;
  measure?: Measure;
  canvas?: { w: number; h: number };
  seed?: string;
  /** Rasterized images for custom layers (by layer id) and a custom background ("background"). */
  customSrc?: Record<string, string>;
  /** CSS font stack of a font id or role (the stage's FontSet; registry fallbacks by default). */
  font?: (font: unknown, role: FontRole) => string;
  /** Font files the page is drawn with (the binder's full files; replaced by subsets on publishing). */
  fonts?: FontSources;
}

/**
 * Turn a composition and an edition's data into a stage input: resolve theme and boxes, lay out
 * every field, and report which fragments and contributors ended up on the page.
 */
export function assemble(comp: CompositionInput, ds: Dataset, opts: AssembleOptions = {}): Assembled {
  const c = composition.parse(comp);
  const seed = opts.seed ?? ds.seed;
  const rnd = createRandom(seed);
  const theme = resolveTheme(c.theme);
  const placements: Assembled["placements"] = [];
  const covered = new Set<string>();
  let hasField = false;
  const inkLayerChars = new Set<string>();

  const inks: Record<string, InkData> = {};
  for (const ink of ds.inks) {
    const frs = ds.fragments.filter((f) => f.type === "glyph" && f.char === ink.char);
    const srcs = frs.map((f) => f.id);
    inks[ink.char] = {
      count: ink.count,
      people: new Set(frs.map((f) => f.contributor)).size,
      items: sampleInk(ink.items, MAX_INK_COPIES, (a) => rnd.fork(`ink:${ink.char}`).shuffle(a)),
      srcs,
    };
  }
  const byId = new Map(ds.fragments.map((f) => [f.id, f]));
  const data: StageData = {
    date: { ...ds.labels, no: ds.no },
    almanac: ds.almanac,
    headline: ds.field.sentences.length || ds.headline.length ? ds.headline : null,
    words: [...ds.field.words]
      .sort((a, b) => b.count - a.count)
      .slice(0, DATE_WORDS)
      .map((w) => ({ text: w.text, srcs: w.srcs })),
    inks,
    stats: ds.stats,
    hours: ds.hours,
  };
  const byContributor = new Map<string, string[]>();
  for (const f of ds.fragments)
    byContributor.set(f.contributor, [...(byContributor.get(f.contributor) ?? []), f.id]);
  const font =
    opts.font ?? ((f: unknown, role: FontRole) => FONTS[isFontId(f) ? f : DEFAULT_FONT[role]].fallback);

  const layers: StageLayer[] = c.layers.map((l) => {
    const box = resolveBox(l.box);
    const props = { ...(l.props as Record<string, unknown>) };
    const out: StageLayer = { id: l.id, type: l.type, box, props };
    if (l.type === "field") {
      const res = layoutField(ds.field, {
        w: box[2],
        h: box[3],
        props: l.props,
        seed: `${seed}|${l.id}`,
        fragments: ds.fragments,
        day: String(ds.labels.day),
        dayFont: font(undefined, "day"),
        ...(opts.raster ? { raster: opts.raster } : {}),
        ...(opts.measure ? { measure: opts.measure } : {}),
      });
      out.field = res.data;
      for (const p of res.placements) {
        placements.push({
          ...p,
          layer: l.id,
          bbox: [p.bbox[0] + box[0], p.bbox[1] + box[1], p.bbox[2], p.bbox[3]],
        });
        const f = byId.get(p.src);
        if (f) covered.add(f.contributor);
      }
      hasField = true;
    }
    if (l.type === "date" && opts.raster) {
      const id = (props.style as DateStyleId | undefined) ?? DEFAULT_DATE_STYLE;
      const prep = (DATE_DRAWERS[id] as DateDrawer).prepare?.({
        w: box[2],
        h: box[3],
        params: (props.params as Record<string, unknown> | undefined) ?? {},
        data,
        contributors: [...byContributor.values()],
        raster: opts.raster,
        rnd: rnd.fork(`date:${l.id}`),
        font,
        layer: out,
      });
      if (prep) {
        out.date = prep;
        for (const group of prep.srcs ?? [])
          for (const src of group.split(" ")) {
            placements.push({ src, bbox: box, layer: l.id });
            const f = byId.get(src);
            if (f) covered.add(f.contributor);
          }
      }
    }
    if (l.type === "ink") {
      const ch = (l.props as { char: string }).char;
      inkLayerChars.add(ch);
      for (const src of inks[ch]?.srcs ?? []) {
        placements.push({ src, bbox: box, layer: l.id });
        const f = byId.get(src);
        if (f) covered.add(f.contributor);
      }
    }
    if (l.type === "custom" && "svg" in l)
      out.src = opts.customSrc?.[l.id] ?? `data:image/svg+xml,${encodeURIComponent(l.svg)}`;
    return out;
  });
  if (layers.some((l) => l.type === "headline"))
    for (const h of ds.headline) {
      const f = byId.get(h.src);
      if (f) covered.add(f.contributor);
    }

  const kinds = {
    words: ds.field.words.length > 0,
    glyphs: ds.field.glyphs.length > 0,
    sentences: ds.field.sentences.length > 0,
  };
  const missingKinds = hasField ? [] : (Object.keys(kinds) as (keyof typeof kinds)[]).filter((k) => kinds[k]);
  // Overlay characters are carried by an ink layer or by a word field that draws overlays.
  const lostChars = ds.inks
    .map((i) => i.char)
    .filter((ch) => !inkLayerChars.has(ch) && !placements.some((p) => inks[ch]?.srcs.includes(p.src)));
  const all = new Set(ds.fragments.map((f) => f.contributor));
  const uncoveredContributors = [...all].filter((x) => !covered.has(x)).sort();

  const background: Background =
    c.background.generator === "custom"
      ? {
          generator: "custom",
          src: opts.customSrc?.background ?? `data:image/svg+xml,${encodeURIComponent(c.background.svg)}`,
        }
      : (c.background as Background);

  return {
    input: {
      specVersion: SPEC_VERSION,
      ...(opts.fonts && Object.keys(opts.fonts).length ? { fonts: opts.fonts } : {}),
      canvas: opts.canvas ?? { ...CANVAS },
      theme,
      background,
      layers,
      seed,
      data,
    },
    placements,
    coverage: { missingKinds, lostChars, contributors: all.size, uncoveredContributors },
  };
}
