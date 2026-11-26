import { canvasRasterizer, type Measure, type Rasterizer } from "@sometimes/field";
import { FONTS, SERIF } from "./components";

/** Browser rasterizer and text measurer for field layout. */
export function domEnv(): { raster: Rasterizer; measure: Measure } {
  const make = (w: number, h: number) =>
    Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = make(1, 1).getContext("2d")!;
  return {
    raster: canvasRasterizer(make, Path2D, SERIF),
    measure: (text, size, font, weight) => {
      ctx.font = `${weight} ${size}px ${FONTS[font] ?? SERIF}`;
      return ctx.measureText(text).width;
    },
  };
}
