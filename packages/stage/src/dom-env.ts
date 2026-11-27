import { canvasRasterizer, type Measure, type Rasterizer } from "@sometimes/field";
import type { FontSet } from "./fonts";

/** Browser rasterizer and text measurer for field layout, with the edition's fonts. */
export function domEnv(fonts: FontSet): { raster: Rasterizer; measure: Measure; font: FontSet["stack"] } {
  const make = (w: number, h: number) =>
    Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = make(1, 1).getContext("2d")!;
  return {
    font: fonts.stack,
    raster: canvasRasterizer(make, Path2D, fonts.stack(undefined, "day")),
    measure: (text, size, font, weight) => {
      ctx.font = `${weight} ${size}px ${fonts.stack(font, "text")}`;
      return ctx.measureText(text).width;
    },
  };
}
