import { z } from "zod";
import { ARRANGEMENT_IDS, ARRANGEMENTS, DEFAULT_ARRANGEMENT } from "./arrangements";
import { fontId } from "./common";

export const fieldProps = z
  .object({
    /** A registered arrangement (ARRANGEMENTS). */
    arrangement: z.enum(ARRANGEMENT_IDS).default(DEFAULT_ARRANGEMENT),
    /** The arrangement's own options, checked against its params. */
    params: z.record(z.string(), z.unknown()).default({}),
    font: fontId.optional(),
    /** Head words (most frequent first) also shown in handwriting by an ink layer: 0–3, default 1. */
    ink: z.number().int().min(0).max(3).optional(),
    /** Head word in the accent color (the page's one accent, L16); default true. */
    accent: z.boolean().optional(),
  })
  .superRefine((p, ctx) => {
    const r = ARRANGEMENTS[p.arrangement].params.strict().safeParse(p.params);
    if (!r.success)
      for (const i of r.error.issues)
        ctx.addIssue({ code: "custom", path: ["params", ...i.path], message: i.message });
  });
export type FieldProps = z.input<typeof fieldProps>;

/** Inline `strokes@1` data or a relative URL to it. */
const srcList = z.array(z.string()).min(1);

/** Positioned fragment-field items (`field.json`). Coordinates are relative to the layer box. */
export const fieldItem = z.discriminatedUnion("k", [
  z.object({
    k: z.literal("word"),
    t: z.string().min(1),
    x: z.number(),
    y: z.number(),
    size: z.number().positive(),
    op: z.number().min(0).max(1).default(1),
    font: fontId.optional(),
    weight: z.number().int().min(100).max(900).optional(),
    fill: z.enum(["ink", "accent", "muted"]).optional(),
    /** Head word also shown in handwriting (the ink layer draws it). */
    ink: z.object({ char: z.string(), count: z.number().int().positive() }).optional(),
    n: z.number().int().positive().optional(),
    src: srcList.optional(),
  }),
  /**
   * One dot per contributor: `p` is flat [x, y, …]; `src[i]` holds dot i's fragment ids,
   * space-separated. `r` set: the dots draw a shape (bigger, darker, counted as content).
   */
  z.object({
    k: z.literal("dust"),
    p: z.array(z.number()),
    src: srcList,
    r: z.number().positive().optional(),
  }),
  /** A horizontal axis at `y` with labelled ticks (timeline). */
  z.object({
    k: z.literal("axis"),
    y: z.number(),
    x0: z.number(),
    x1: z.number(),
    ticks: z.array(z.object({ x: z.number(), t: z.string() })),
  }),
]);
export type FieldItem = z.infer<typeof fieldItem>;

export const fieldData = z.object({
  box: z.tuple([z.number().positive(), z.number().positive()]),
  seed: z.string(),
  items: z.array(fieldItem),
});
export type FieldData = z.infer<typeof fieldData>;
