/**
 * Shape masks of the field: the single place a shape is declared. Its point test lives in
 * @sometimes/field under the same name. Glyph ("glyph:<char>") and path masks are rasterized and
 * are not shapes.
 */
export interface MaskDef {
  /** Whether the `irregularity` prop roughens this shape. */
  irregular: boolean;
}

export const MASKS = {
  rect: { irregular: false },
  circle: { irregular: false },
  ellipse: { irregular: false },
  diamond: { irregular: false },
  arch: { irregular: false },
  blob: { irregular: true },
} as const satisfies Record<string, MaskDef>;

export type ShapeMaskName = keyof typeof MASKS;
export const SHAPE_MASKS = Object.keys(MASKS) as [ShapeMaskName, ...ShapeMaskName[]];
/** Shapes the `irregularity` prop applies to. */
export const IRREGULAR_MASKS = SHAPE_MASKS.filter((m) => MASKS[m].irregular);
