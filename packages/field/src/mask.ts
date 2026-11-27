import type { Random } from "@sometimes/seed";
import type { ShapeMaskName } from "@sometimes/spec";

/** Alpha raster of a shape, `w * h` bytes, row-major; > 127 means inside. */
export type Alpha = ArrayLike<number>;

/**
 * Injected rasterizer so the same layout code runs in the browser (OffscreenCanvas) and in Node
 * (@napi-rs/canvas). Both draw into a `w x h` canvas and return its alpha channel.
 */
export interface Rasterizer {
  /** One character filling the canvas, in the given CSS font family. */
  glyph(ch: string, w: number, h: number): Alpha;
  /** SVG path data in unit coordinates (0–1), scaled to the canvas. */
  path(d: string, w: number, h: number): Alpha;
}

interface Ctx {
  fillStyle: unknown;
  font: string;
  textAlign: string;
  textBaseline: string;
  fillText(t: string, x: number, y: number): void;
  scale(x: number, y: number): void;
  fill(p: unknown): void;
  getImageData(x: number, y: number, w: number, h: number): { data: ArrayLike<number> };
}

/** Rasterizer over any canvas implementation with a 2D context and Path2D. */
export function canvasRasterizer(
  createCanvas: (w: number, h: number) => { getContext(type: "2d"): unknown },
  Path2DCtor: new (d: string) => unknown,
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
    path: (d, w, h) =>
      draw(w, h, (ctx) => {
        ctx.scale(w, h);
        ctx.fill(new Path2DCtor(d));
      }),
  };
}

export interface MaskSpec {
  mask: string;
  path?: string | undefined;
  irregularity?: number | undefined;
}

/**
 * Mask as a grid of `gw x gh` cells (1 = inside). Geometric masks and blobs are evaluated at cell
 * centers; glyph and path masks are rasterized at grid resolution.
 */
export function buildMask(
  spec: MaskSpec,
  gw: number,
  gh: number,
  random: Random,
  raster?: Rasterizer,
): Uint8Array {
  const out = new Uint8Array(gw * gh);
  const fromAlpha = (a: Alpha) => {
    for (let i = 0; i < out.length; i++) out[i] = a[i]! > 127 ? 1 : 0;
    return out;
  };
  if (spec.mask.startsWith("glyph:") || spec.mask === "path") {
    if (!raster) throw new Error(`mask "${spec.mask}" needs a rasterizer`);
    return fromAlpha(
      spec.mask === "path" ? raster.path(spec.path ?? "", gw, gh) : raster.glyph(spec.mask.slice(6), gw, gh),
    );
  }
  const inside = shapeTest(spec, random);
  for (let r = 0; r < gh; r++)
    for (let c = 0; c < gw; c++) out[r * gw + c] = inside((c + 0.5) / gw, (r + 0.5) / gh, gw / gh) ? 1 : 0;
  return out;
}

type PointTest = (u: number, v: number, aspect: number) => boolean;

/**
 * Point test of every shape declared in @sometimes/spec's MASKS (unit coordinates; `aspect` = w / h
 * of the box). A declared shape without a test here fails to compile.
 */
const SHAPES: Record<ShapeMaskName, (spec: MaskSpec, random: Random) => PointTest> = {
  rect: () => () => true,
  circle: () => (u, v, a) => {
    const r = Math.min(a, 1) / 2;
    return Math.hypot((u - 0.5) * a, v - 0.5) <= r;
  },
  ellipse: () => (u, v) => (u - 0.5) ** 2 / 0.25 + (v - 0.5) ** 2 / 0.25 <= 1,
  diamond: () => (u, v) => Math.abs(u - 0.5) * 2 + Math.abs(v - 0.5) * 2 <= 1,
  // Semicircle on top of a rectangle; the radius is half the width.
  arch: () => (u, v, a) => {
    const r = a / 2;
    const y = v;
    return y >= r || Math.hypot((u - 0.5) * a, y - r) <= r;
  },
  blob: (spec, random) => {
    const amp = (spec.irregularity ?? 0.4) * 0.28;
    const harmonics = [2, 3, 4, 5, 7].map(
      (k) => [k, random() * Math.PI * 2, ((random() * 0.7 + 0.3) / k) * 2] as const,
    );
    const radius = (t: number) =>
      1 + (amp * harmonics.reduce((s, [k, ph, a]) => s + a * Math.sin(k * t + ph), 0)) / 1.6;
    return (u, v) => {
      const dx = (u - 0.5) / 0.44;
      const dy = (v - 0.5) / 0.44;
      return Math.hypot(dx, dy) <= radius(Math.atan2(dy, dx));
    };
  },
};

function shapeTest(spec: MaskSpec, random: Random): PointTest {
  const shape = SHAPES[spec.mask as ShapeMaskName];
  if (!shape) throw new Error(`unknown field mask "${spec.mask}"`);
  return shape(spec, random);
}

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
