import { addDays, type EditionDate, editionFor, localDate } from "@sometimes/almanac";
import { encodedStrokes, STROKE_LIMITS } from "@sometimes/spec";
import { checkLimits, decode } from "@sometimes/strokes";
import { z } from "zod";

const len = (s: string) => [...s].length;
const EDGE_PUNCT = /^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu;
const LINK = /https?:|www\.|[a-z0-9-]+\.(com|cn|net|org|top|xyz|io)\b/i;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;
const CONTACT = /微信|[vV][xX]|[wW][xX][:：]|[qQ][qQ][:：号]|\d{5,}/;

const cell = z.object({
  v: z.literal(1),
  w: z.literal(256),
  h: z.literal(256),
  durationMs: z.number().int().min(0).max(STROKE_LIMITS.durationMs),
  strokes: encodedStrokes.min(1),
});

const target = z.enum(["next"]).optional();

export const submission = z.discriminatedUnion("type", [
  z.object({ type: z.literal("word"), text: z.string().max(64), for: target }),
  z.object({ type: z.literal("sentence"), text: z.string().max(256), for: target }),
  z.object({
    type: z.literal("handwriting"),
    cells: z.array(cell).min(1).max(STROKE_LIMITS.cells),
    for: target,
  }),
]);
export type Submission = z.infer<typeof submission>;

export type Normalized =
  | { type: "word" | "sentence"; text: string }
  | { type: "handwriting"; cells: { strokes: number[][]; durationMs: number }[] };

/** Validate and normalize one submission (01 §3.2); returns problems instead of throwing. */
export function normalize(
  s: Submission,
): { ok: true; value: Normalized } | { ok: false; problems: string[] } {
  if (s.type === "word") {
    const text = s.text.normalize("NFKC").replace(EDGE_PUNCT, "");
    const problems: string[] = [];
    if (len(text) < 1 || len(text) > 8) problems.push("word must be 1-8 characters");
    if (/\s/.test(text)) problems.push("word must not contain spaces");
    if (LINK.test(text) || /\d{3,}/.test(text)) problems.push("word must not contain links or digit strings");
    return problems.length ? { ok: false, problems } : { ok: true, value: { type: "word", text } };
  }
  if (s.type === "sentence") {
    const text = s.text.normalize("NFKC").trim();
    const problems: string[] = [];
    if (len(text) < 2 || len(text) > 60) problems.push("sentence must be 2-60 characters");
    if (LINK.test(text) || EMAIL.test(text) || CONTACT.test(text))
      problems.push("sentence must not contain contact details");
    return problems.length ? { ok: false, problems } : { ok: true, value: { type: "sentence", text } };
  }
  const problems = s.cells.flatMap((c, i) =>
    checkLimits(decode(c.strokes)).map((p) => `cell ${i + 1}: ${p}`),
  );
  if (JSON.stringify(s.cells).length > STROKE_LIMITS.bytes)
    problems.push(`handwriting over ${STROKE_LIMITS.bytes} bytes`);
  return problems.length
    ? { ok: false, problems }
    : {
        ok: true,
        value: {
          type: "handwriting",
          cells: s.cells.map((c) => ({ strokes: c.strokes, durationMs: c.durationMs })),
        },
      };
}

/** Edition a submission belongs to: BR-3, or tomorrow when the reader turned the calendar to it (BR-3a). */
export function targetEdition(now: Date, forNext: boolean): EditionDate {
  return forNext ? addDays(localDate(now), 1) : editionFor(now);
}

/** BR-6: per-device quota for one edition. */
export const QUOTA = { word: 5, sentence: 3, handwriting: 3 } as const;

/** Report body (03 §4.4). */
export const report = z.object({
  edition: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  layer: z.string().max(64).optional(),
  fragmentId: z.string().max(64).optional(),
  reason: z.string().trim().min(1).max(200),
});
