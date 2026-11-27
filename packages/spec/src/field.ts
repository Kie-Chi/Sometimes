import { z } from "zod";
import { charCount, fontFamily } from "./common";
import { IRREGULAR_MASKS, SHAPE_MASKS } from "./masks";

export const FIELD_VARIANTS = ["cloud", "mixed", "scatter"] as const;
export const FIELD_CONTENT = ["words", "glyphs", "micro"] as const;

export const fieldMask = z.union([
  z.enum(SHAPE_MASKS),
  z.literal("path"),
  z.string().refine((s) => s.startsWith("glyph:") && charCount(s.slice(6)) === 1, {
    message: 'expected "glyph:<one character>"',
  }),
]);
export type FieldMask = z.infer<typeof fieldMask>;

/** SVG path data in unit coordinates (0–1), scaled to the layer box. */
const unitPath = z
  .string()
  .max(4096)
  .regex(/^[MLHVCSQTAZmlhvcsqtaz0-9.,\s-]+$/, "path data only");

export const fieldProps = z
  .object({
    variant: z.enum(FIELD_VARIANTS).default("mixed"),
    content: z
      .array(z.enum(FIELD_CONTENT))
      .min(1)
      .refine((a) => new Set(a).size === a.length, { message: "duplicate content kind" })
      .optional(),
    mask: fieldMask.default("rect"),
    path: unitPath.optional(),
    irregularity: z.number().min(0).max(1).optional(),
    edge: z.enum(["hard", "soft", "ragged"]).optional(),
    packing: z.enum(["tight", "loose"]).optional(),
    angles: z.array(z.number().min(-90).max(90)).min(1).max(8).optional(),
    scale: z.enum(["linear", "sqrt", "log", "pow"]).optional(),
    sizeRange: z
      .tuple([z.number().min(6).max(400), z.number().min(6).max(400)])
      .refine(([a, b]) => a <= b, { message: "min must not exceed max" })
      .optional(),
    font: z.union([fontFamily, z.literal("mixed")]).optional(),
    weight: z.enum(["regular", "bold", "contrast"]).optional(),
    palette: z.enum(["mono", "accent-top", "muted"]).optional(),
    inkMode: z.enum(["overlay", "off"]).optional(),
    density: z.number().min(0).max(1).optional(),
    flow: z.number().min(-180).max(180).optional(),
    tilt: z.number().min(0).max(30).optional(),
    glyphSize: z.number().min(0.3).max(3).optional(),
    /** Most frequent words shown as text (rare words aside). */
    top: z.number().int().min(3).max(60).optional(),
    /** Every fragment not shown as text becomes a faint dot, so a few words carry the field. */
    dust: z.boolean().optional(),
  })
  .superRefine((p, ctx) => {
    if (p.mask === "path" && !p.path)
      ctx.addIssue({ code: "custom", path: ["path"], message: 'mask "path" needs a path' });
    if (p.irregularity !== undefined && !(IRREGULAR_MASKS as string[]).includes(p.mask))
      ctx.addIssue({
        code: "custom",
        path: ["irregularity"],
        message: `irregularity only applies to mask ${IRREGULAR_MASKS.map((m) => `"${m}"`).join(", ")}`,
      });
  });
export type FieldProps = z.input<typeof fieldProps>;

/** Inline `strokes@1` data or a relative URL to it. */
const strokesRef = z.union([z.string(), z.array(z.array(z.number().int()))]);
const srcList = z.array(z.string()).min(1);

/** Positioned fragment-field items (`field.json`). Coordinates are relative to the layer box. */
export const fieldItem = z.discriminatedUnion("k", [
  z.object({
    k: z.literal("word"),
    t: z.string().min(1),
    x: z.number(),
    y: z.number(),
    size: z.number().positive(),
    rot: z.number().default(0),
    op: z.number().min(0).max(1).default(1),
    font: fontFamily.optional(),
    weight: z.number().int().min(100).max(900).optional(),
    fill: z.enum(["ink", "accent", "muted"]).optional(),
    vertical: z.boolean().optional(),
    ink: z.union([z.string(), z.object({ char: z.string(), count: z.number().int().positive() })]).optional(),
    n: z.number().int().positive().optional(),
    src: srcList.optional(),
  }),
  z.object({
    k: z.literal("glyph"),
    x: z.number(),
    y: z.number(),
    size: z.number().positive(),
    rot: z.number().default(0),
    op: z.number().min(0).max(1).default(1),
    strokes: strokesRef,
    src: srcList,
  }),
  z.object({
    k: z.literal("micro"),
    d: z.string().min(1),
    t: z.string().min(1),
    src: srcList,
  }),
  /** Dots for fragments not shown as text: `p` is flat [x, y, …]; `src[i]` holds dot i's ids, space-separated. */
  z.object({
    k: z.literal("dust"),
    p: z.array(z.number()),
    src: srcList,
  }),
]);
export type FieldItem = z.infer<typeof fieldItem>;

export const fieldData = z.object({
  box: z.tuple([z.number().positive(), z.number().positive()]),
  seed: z.string(),
  items: z.array(fieldItem),
});
export type FieldData = z.infer<typeof fieldData>;
