import { z } from "zod";
import { composition } from "./composition";

/**
 * What leads a page besides the date (layout-editor skill directions): the headline, one large
 * handwritten character, the words of the field, or the date itself when everything else is small.
 */
export const HEROES = ["headline", "ink", "field", "date"] as const;
export type Hero = (typeof HEROES)[number];

/** Material summary handed to the composer (03 §3, get_brief). */
export const brief = z.object({
  edition: z.object({ date: z.string(), no: z.number().int(), seed: z.string() }),
  almanac: z.object({
    lunar: z.string(),
    ganzhi: z.string(),
    jieqi: z.string(),
    jieqiDay: z.number().int(),
    sunrise: z.string(),
    sunset: z.string(),
  }),
  counts: z.object({
    fragments: z.number().int(),
    contributors: z.number().int(),
    sites: z.number().int(),
    words: z.number().int(),
    sentences: z.number().int(),
    glyphs: z.number().int(),
  }),
  hotWords: z.array(z.object({ text: z.string(), count: z.number().int(), ink: z.number().int() })).max(30),
  rareWords: z.array(z.string()).max(5),
  inks: z.array(z.object({ char: z.string(), copies: z.number().int(), people: z.number().int() })),
  sentences: z.object({ total: z.number().int(), sample: z.array(z.string()).max(12) }),
  hours: z.object({
    perHour: z.array(z.number().int()).length(24),
    peak: z.tuple([z.number().int(), z.number().int()]),
  }),
  headline: z.array(z.object({ text: z.string(), src: z.string() })).nullable(),
  /** Today's signals for choosing a direction, date style and arrangement (layout-editor skill). */
  signals: z.object({
    /** Distinct words written today. */
    words: z.number().int(),
    /** Share of word fragments that are the most written word (0–1). */
    headShare: z.number(),
    /** Share of all fragments written in the busiest three hours (0–1; even spread is 0.125). */
    peakShare: z.number(),
    /** Today is the first day of a solar term (节气). */
    jieqi: z.boolean(),
    /** Today is the 1st of the month, or the 1st of a lunar month (初一). */
    firstOfMonth: z.boolean(),
    newMoon: z.boolean(),
    /** What the recent editions used, newest first (one entry per edition that had it). */
    recentHeroes: z.array(z.enum(HEROES)),
    recentDateStyles: z.array(z.string()),
    recentArrangements: z.array(z.string()),
    recentThemes: z.array(z.string()),
    recentBackgrounds: z.array(z.string()),
    /** Fonts of each recent edition, joined with "+". */
    recentFonts: z.array(z.string()),
  }),
  editor: z.object({ question: z.string(), yi: z.string(), ji: z.string(), rareNote: z.string() }),
  recent: z.array(
    z.object({
      date: z.string(),
      preset: z.string().optional(),
      fingerprint: z.string(),
      summary: z.string(),
      /** What it used (absent: none). */
      hero: z.enum(HEROES).optional(),
      dateStyle: z.string().optional(),
      arrangement: z.string().optional(),
      theme: z.string().optional(),
      background: z.string().optional(),
      fonts: z.array(z.string()).optional(),
    }),
  ),
  guide: z.object({
    style: z.string(),
    required: z.array(z.string()),
    rules: z.array(z.string()),
    rounds: z.number().int(),
    previews: z.number().int(),
  }),
});
export type Brief = z.infer<typeof brief>;
export type RecentEdition = Brief["recent"][number];

/** The headline step's model output: 2–4 verbatim pieces from different contributors (FR-CL-7). */
export const headlinePick = z.object({
  pieces: z
    .array(z.object({ src: z.string(), text: z.string().min(1) }))
    .min(2)
    .max(4),
});
export type HeadlinePick = z.infer<typeof headlinePick>;

export const issue = z.object({ rule: z.string(), layer: z.string(), detail: z.string() });

export const tryLayoutArgs = z.object({
  doc: composition,
  preview: z.boolean().optional(),
});

export const tryLayoutResult = z.object({
  ok: z.boolean(),
  issues: z.array(issue),
  metrics: z.record(z.string(), z.unknown()).optional(),
  previewsLeft: z.number().int(),
  roundsLeft: z.number().int(),
  error: z.enum(["PREVIEW_EXHAUSTED", "ROUNDS_EXHAUSTED", "INVALID_DOC"]).optional(),
});
export type TryLayoutResultData = z.infer<typeof tryLayoutResult>;

export const submitResult = z.object({ ok: z.boolean(), error: z.enum(["NOT_OK", "NO_LAYOUT"]).optional() });

const empty = z.object({});

/** Function-calling tool definitions (OpenAI format) generated from the zod schemas. */
export const COMPOSER_TOOLS = {
  get_brief: {
    description: "Today's material summary, almanac, recent layouts and the style guide.",
    args: empty,
  },
  list_components: {
    description: "Component catalog with props schemas, themes, background generators and example presets.",
    args: empty,
  },
  try_layout: {
    description:
      "Render and lint a composition. Returns issues; set preview to also get an annotated image (at most 3 per edition, 4 rounds in total).",
    args: tryLayoutArgs,
  },
  submit: {
    description: "Publish the last composition; succeeds only if the last try_layout was ok.",
    args: empty,
  },
} as const;
export type ComposerToolName = keyof typeof COMPOSER_TOOLS;

export function toolDefinitions() {
  return Object.entries(COMPOSER_TOOLS).map(([name, t]) => ({
    type: "function" as const,
    function: { name, description: t.description, parameters: z.toJSONSchema(t.args, { io: "input" }) },
  }));
}
