/** Alpha raster of a shape, `w * h` bytes, row-major; > 127 means inside. */
export type Alpha = ArrayLike<number>;

/**
 * Injected rasterizer so the same layout code runs in the browser (OffscreenCanvas) and in Node
 * (@napi-rs/canvas). Both draw into a `w x h` canvas and return its alpha channel.
 */
export interface Rasterizer {
  /** One character filling the canvas, in the given CSS font family. */
  glyph(ch: string, w: number, h: number): Alpha;
  /** A short text (e.g. the day "27") as large as fits, centered, in the given font and weight. */
  text(t: string, w: number, h: number, font: string, weight: number): Alpha;
}

/** Font size at which a text of `width1` px per 1px size fits a `w x h` box (cap height ~0.74). */
export const fitTextSize = (width1: number, w: number, h: number) => Math.min(h / 0.74, w / width1);

interface Ctx {
  fillStyle: unknown;
  font: string;
  textAlign: string;
  textBaseline: string;
  fillText(t: string, x: number, y: number): void;
  getImageData(x: number, y: number, w: number, h: number): { data: ArrayLike<number> };
  measureText(t: string): { width: number };
}

/** Rasterizer over any canvas implementation with a 2D context. */
export function canvasRasterizer(
  createCanvas: (w: number, h: number) => { getContext(type: "2d"): unknown },
  fontFamily: string,
): Rasterizer {
  const draw = (w: number, h: number, paint: (ctx: Ctx) => void): Alpha => {
    const ctx = createCanvas(w, h).getContext("2d") as Ctx;
    ctx.fillStyle = "#000";
    paint(ctx);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4 + 3]!;
    return out;
  };
  return {
    glyph: (ch, w, h) =>
      draw(w, h, (ctx) => {
        const size = Math.min(w, h);
        ctx.font = `900 ${size}px ${fontFamily}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(ch, w / 2, h / 2);
      }),
    text: (t, w, h, font, weight) =>
      draw(w, h, (ctx) => {
        ctx.font = `${weight} 100px ${font}`;
        const size = fitTextSize(ctx.measureText(t).width / 100, w, h);
        ctx.font = `${weight} ${size}px ${font}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(t, w / 2, h / 2);
      }),
  };
}

export type ShapeName = keyof typeof SHAPES;

/** A geometric shape as a grid of `gw x gh` cells (1 = inside), evaluated at cell centers. */
export function shapeMask(name: ShapeName, gw: number, gh: number): Uint8Array {
  const out = new Uint8Array(gw * gh);
  const inside = SHAPES[name];
  for (let r = 0; r < gh; r++)
    for (let c = 0; c < gw; c++) out[r * gw + c] = inside((c + 0.5) / gw, (r + 0.5) / gh, gw / gh) ? 1 : 0;
  return out;
}

type PointTest = (u: number, v: number, aspect: number) => boolean;

/** Point tests of the shapes the arrangements trace (unit coordinates; `aspect` = w / h of the box). */
const SHAPES = {
  // As large as the box allows.
  circle: (u, v, a) => Math.hypot((u - 0.5) * a, v - 0.5) <= Math.min(a, 1) / 2,
  // Semicircle on top of a rectangle; the radius is half the width.
  arch: (u, v, a) => {
    const r = a / 2;
    return v >= r || Math.hypot((u - 0.5) * a, v - r) <= r;
  },
} satisfies Record<string, PointTest>;

/** Summed-area table for O(1) "how many cells of this rect are inside the mask". */
export function integral(
  mask: Uint8Array,
  gw: number,
  gh: number,
): (c0: number, r0: number, c1: number, r1: number) => number {
  const W = gw + 1;
  const s = new Int32Array(W * (gh + 1));
  for (let r = 0; r < gh; r++) {
    let row = 0;
    for (let c = 0; c < gw; c++) {
      row += mask[r * gw + c]!;
      s[(r + 1) * W + c + 1] = s[r * W + c + 1]! + row;
    }
  }
  // Inclusive cell rect.
  return (c0, r0, c1, r1) =>
    s[(r1 + 1) * W + c1 + 1]! - s[r0 * W + c1 + 1]! - s[(r1 + 1) * W + c0]! + s[r0 * W + c0]!;
}
