import { z } from "zod";
import { background } from "./background";
import { canvasSchema, fontId, singleChar, text } from "./common";
import { specLayer } from "./components";
import { theme } from "./theme";
import { LIMITS } from "./tokens";
import { SPEC_MAJOR } from "./version";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoInstant = z.iso.datetime({ offset: true });

export const almanacData = z.object({
  weekday: z.number().int().min(1).max(7),
  lunar: z.object({ yearGanzhi: z.string(), zodiac: z.string(), month: z.string(), day: z.string() }),
  jieqi: z.object({ current: z.string(), dayIndex: z.number().int().min(1) }),
  sun: z.object({ rise: isoInstant, set: isoInstant, place: z.string() }),
});
export type AlmanacData = z.infer<typeof almanacData>;

export const headlinePiece = z.object({ text: z.string().min(1), src: z.string().min(1) });

export const pageSpec = z.object({
  specVersion: z.string().regex(new RegExp(`^${SPEC_MAJOR}\\.\\d+$`)),
  edition: z.object({
    space: z.string().min(1),
    date: isoDate,
    no: z.number().int().positive(),
    revision: z.number().int().positive(),
    state: z.enum(["published", "closed"]),
  }),
  almanac: almanacData,
  canvas: canvasSchema,
  theme,
  background,
  /** Per-edition font subsets, relative to the spec (fonts/<file>.woff2). */
  fonts: z.partialRecord(fontId, z.string()).optional(),
  collected: z.object({
    headline: z
      .object({ pieces: z.array(headlinePiece).min(1).max(LIMITS.headlinePieces) })
      .refine((h) => [...h.pieces.map((p) => p.text).join("")].length <= LIMITS.headlineChars, {
        message: `headline must be at most ${LIMITS.headlineChars} characters`,
      })
      .nullable(),
    inks: z.array(
      z.object({ char: singleChar, count: z.number().int().positive(), strokes: z.string().min(1) }),
    ),
  }),
  layers: z.array(specLayer).min(1).max(LIMITS.specLayers),
  excerpt: z.object({ char: singleChar.optional(), headline: text(LIMITS.headlineChars) }),
  stats: z.object({
    fragments: z.number().int().nonnegative(),
    contributors: z.number().int().nonnegative(),
    sites: z.number().int().nonnegative(),
  }),
  links: z.object({
    self: z.url(),
    png: z.object({ story: z.string(), og: z.string(), readme: z.string() }),
    prev: isoDate.nullable(),
    next: isoDate.nullable(),
  }),
});
export type PageSpec = z.infer<typeof pageSpec>;
