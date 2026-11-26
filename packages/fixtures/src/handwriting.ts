import { createRandom } from "@sometimes/seed";
import type { EncodedStrokes } from "@sometimes/spec";
import { encode, type Stroke } from "@sometimes/strokes";

/** Key points of a few characters in a 256 cell; each copy is a jittered, sheared, rotated variant. */
const KEYPOINTS: Record<string, [number, number][][]> = {
  困: [
    [
      [52, 40],
      [52, 222],
    ],
    [
      [52, 40],
      [206, 40],
      [206, 222],
    ],
    [
      [84, 96],
      [174, 96],
    ],
    [
      [128, 58],
      [128, 198],
    ],
    [
      [124, 102],
      [78, 168],
    ],
    [
      [132, 102],
      [180, 160],
    ],
    [
      [52, 222],
      [206, 222],
    ],
  ],
  月: [
    [
      [82, 36],
      [80, 170],
      [50, 228],
    ],
    [
      [82, 36],
      [186, 36],
      [186, 206],
      [160, 226],
    ],
    [
      [82, 98],
      [186, 98],
    ],
    [
      [82, 152],
      [186, 152],
    ],
  ],
  冷: [
    [
      [42, 66],
      [64, 88],
    ],
    [
      [38, 178],
      [76, 140],
    ],
    [
      [152, 26],
      [92, 104],
    ],
    [
      [152, 26],
      [226, 104],
    ],
    [
      [144, 104],
      [160, 120],
    ],
    [
      [100, 142],
      [192, 142],
      [150, 182],
    ],
    [
      [150, 172],
      [152, 236],
    ],
  ],
  好: [
    [
      [75, 40],
      [64, 80],
      [52, 118],
      [75, 131],
      [112, 150],
    ],
    [
      [102, 95],
      [95, 140],
      [75, 180],
      [42, 220],
    ],
    [
      [28, 138],
      [75, 131],
      [125, 122],
    ],
    [
      [142, 58],
      [180, 54],
      [222, 50],
      [205, 72],
      [185, 92],
    ],
    [
      [184, 95],
      [186, 150],
      [187, 210],
      [177, 220],
      [165, 212],
    ],
    [
      [132, 148],
      [185, 142],
      [237, 136],
    ],
  ],
};

export const HANDWRITTEN_CHARS = Object.keys(KEYPOINTS);

/** Simulated handwriting of `ch` by one person; deterministic per seed. */
export function simulateGlyph(ch: string, seed: number | string): EncodedStrokes {
  const kp = KEYPOINTS[ch];
  if (!kp) throw new Error(`no simulated handwriting for ${ch}`);
  const r = createRandom(seed);
  const ang = (r() - 0.5) * 0.16;
  const sc = 0.84 + r() * 0.18;
  const dx = (r() - 0.5) * 20;
  const dy = (r() - 0.5) * 20;
  const sh = (r() - 0.5) * 0.14;
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const tf = ([x0, y0]: [number, number]): [number, number] => {
    const x = (x0 + (r() - 0.5) * 12 - 128) * sc;
    const y = (y0 + (r() - 0.5) * 12 - 128) * sc;
    const xs = x + y * sh;
    return [128 + xs * cos - y * sin + dx, 128 + xs * sin + y * cos + dy];
  };
  let t = 0;
  const strokes: Stroke[] = kp.map((keys) => {
    const pts = keys.map(tf);
    const out: Stroke = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i]!;
      const [bx, by] = pts[i + 1]!;
      const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 8));
      for (let j = 0; j < n; j++) {
        const u = j / n;
        t += 12 + r() * 6;
        out.push({ x: ax + (bx - ax) * u, y: ay + (by - ay) * u, t, p: 90 + r() * 140 });
      }
    }
    const [lx, ly] = pts[pts.length - 1]!;
    t += 12;
    out.push({ x: lx, y: ly, t, p: 70 });
    t += 200 + r() * 150;
    return out;
  });
  return encode(strokes);
}
