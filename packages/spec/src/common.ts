import { z } from "zod";
import { FONT_IDS } from "./fonts";
import { CANVAS, COLOR_ROLES, GRID, SIZE_TOKENS } from "./tokens";

/** Counts user-perceived characters (code points), not UTF-16 units. */
export const charCount = (s: string): number => [...s].length;

export const text = (max: number) =>
  z
    .string()
    .min(1)
    .refine((s) => charCount(s) <= max, { message: `at most ${max} characters` });

export const singleChar = z.string().refine((s) => charCount(s) === 1, { message: "exactly one character" });

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected #rrggbb");

export const layerId = z.string().regex(/^[a-z][a-z0-9_-]{0,23}$/, "lowercase id, max 24 chars");

/** `[x, y, w, h]` in logical canvas px. Bounds are checked by lint (L2), not here. */
export const pxBox = z.tuple([z.number(), z.number(), z.number().positive(), z.number().positive()]);
export type PxBox = z.infer<typeof pxBox>;

/** Box in grid cells, only accepted in compositions. */
export const gridBox = z.object({
  grid: z.tuple([
    z.number().int(),
    z.number().int(),
    z.number().int().positive(),
    z.number().int().positive(),
  ]),
});
export const compBox = z.union([pxBox, gridBox]);
export type CompBox = z.infer<typeof compBox>;

export function resolveBox(box: CompBox): PxBox {
  if (Array.isArray(box)) return box;
  const [c, r, w, h] = box.grid;
  return [c * GRID.cell, r * GRID.cell, w * GRID.cell, h * GRID.cell];
}

export const sizeToken = z.enum(
  Object.keys(SIZE_TOKENS) as [keyof typeof SIZE_TOKENS, ...(keyof typeof SIZE_TOKENS)[]],
);
export const fixedSize = z.union([sizeToken, z.number().min(20).max(360)]);
/** `fit` lets the renderer pick the largest size that fits the box; it is resolved before publishing. */
export const compSize = z.union([fixedSize, z.literal("fit")]);

export function sizeToPx(size: z.infer<typeof fixedSize>): number {
  return typeof size === "number" ? size : SIZE_TOKENS[size];
}

export const colorRole = z.enum(COLOR_ROLES);

export const fontId = z.enum(FONT_IDS);

/** Style props shared by every layer. */
export const commonStyle = {
  font: fontId.optional(),
  color: colorRole.optional(),
  rotate: z.number().min(-180).max(180).optional(),
  opacity: z.number().min(0.2).max(1).optional(),
  blend: z.enum(["normal", "multiply", "screen"]).optional(),
};

export const canvasSchema = z.object({ w: z.literal(CANVAS.w), h: z.literal(CANVAS.h) });
