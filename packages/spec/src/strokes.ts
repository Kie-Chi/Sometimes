import { z } from "zod";
import { singleChar } from "./common";

/** Logical size of one handwriting cell. */
export const CELL = 256;
export const STROKE_LIMITS = {
  strokes: 24,
  points: 800,
  durationMs: 30_000,
  bytes: 24 * 1024,
  cells: 4,
} as const;

/**
 * `strokes@1`: each stroke is a flat int array; the first point is absolute `x, y, t, p`,
 * the following points are deltas from the previous one.
 */
export const encodedStroke = z
  .array(z.number().int())
  .min(4)
  .refine((a) => a.length % 4 === 0, { message: "length must be a multiple of 4" });
export const encodedStrokes = z.array(encodedStroke).max(STROKE_LIMITS.strokes);
export type EncodedStrokes = z.infer<typeof encodedStrokes>;

/** Overlay file `inks/<codepoint>.json`. */
export const inkFile = z.object({
  char: singleChar,
  count: z.number().int().positive(),
  items: z.array(encodedStrokes).min(1),
});
export type InkFile = z.infer<typeof inkFile>;
