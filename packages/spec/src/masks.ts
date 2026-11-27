/**
 * Shape masks of the field: the single place a shape is declared. Its point test lives in
 * @sometimes/field under the same name. Glyph ("glyph:<char>") and path masks are rasterized and
 * are not shapes.
 */
export interface MaskDef {
  /** What the shape is, as the editor reads it. */
  label: string;
}

export const MASKS = {
  rect: { label: "矩形" },
  circle: { label: "圆" },
  arch: { label: "拱" },
} as const satisfies Record<string, MaskDef>;

export type ShapeMaskName = keyof typeof MASKS;
export const SHAPE_MASKS = Object.keys(MASKS) as [ShapeMaskName, ...ShapeMaskName[]];
