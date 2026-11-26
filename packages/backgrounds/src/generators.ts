import { createRandom, type Random } from "@sometimes/seed";
import type { Background, EncodedStrokes, RecipeElement, Theme } from "@sometimes/spec";
import { decode, normalize } from "@sometimes/strokes";
import { createNoise2D } from "simplex-noise";

/** The subset of CanvasRenderingContext2D the generators use; satisfied by browsers and @napi-rs/canvas. */
export type Ctx = Pick<
  CanvasRenderingContext2D,
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "lineCap"
  | "globalAlpha"
  | "fillRect"
  | "beginPath"
  | "moveTo"
  | "lineTo"
  | "stroke"
  | "fill"
  | "arc"
  | "save"
  | "restore"
  | "translate"
  | "scale"
  | "createRadialGradient"
  | "createLinearGradient"
>;

export interface BackgroundContext {
  w: number;
  h: number;
  theme: Theme;
  seed: string;
  /** Submissions per hour (ripple@1). */
  hours?: number[];
  /** Contributor count (stars@1: one star each). */
  contributors?: number;
  /** Handwriting used by inkflow@1's `inkFrom` (one copy of that character). */
  inkStrokes?: EncodedStrokes;
}

const rgba = (hex: string, a: number) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
};

const areaScale = (c: BackgroundContext) => (c.w * c.h) / (900 * 1500);

function fillPaper(x: Ctx, c: BackgroundContext) {
  x.fillStyle = c.theme.paper;
  x.fillRect(0, 0, c.w, c.h);
}

function grain(x: Ctx, c: BackgroundContext, r: Random) {
  const n = Math.round(14000 * areaScale(c));
  for (let i = 0; i < n; i++) {
    x.fillStyle = r() < 0.5 ? "rgba(0,0,0,.03)" : "rgba(255,255,255,.06)";
    x.fillRect(r() * c.w, r() * c.h, 1.4, 1.4);
  }
}

function glow(
  x: Ctx,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  alpha: number,
  c: BackgroundContext,
) {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, radius);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  x.fillStyle = g;
  x.fillRect(0, 0, c.w, c.h);
}

/** Resolve a recipe color: a theme role or a hex tint. */
type Role = "paper" | "ink" | "accent" | "muted";
const col = (c: BackgroundContext, v: string | undefined, fallback: Role): string =>
  v === undefined ? c.theme[fallback] : v.startsWith("#") ? v : c.theme[v as Role];

function line(x: Ctx, x0: number, y0: number, x1: number, y1: number) {
  x.beginPath();
  x.moveTo(x0, y0);
  x.lineTo(x1, y1);
  x.stroke();
}

/** Draw one recipe@1 element (03 §2.2). Each element gets its own random substream. */
function drawElement(x: Ctx, e: RecipeElement, c: BackgroundContext, r: Random) {
  const short = Math.min(c.w, c.h);
  switch (e.el) {
    case "wash": {
      const a = ((e.angle ?? 90) * Math.PI) / 180;
      const d = (Math.abs(Math.cos(a)) * c.w + Math.abs(Math.sin(a)) * c.h) / 2;
      const [cx, cy, dx, dy] = [c.w / 2, c.h / 2, Math.cos(a) * d, Math.sin(a) * d];
      const g = x.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
      const alpha = e.opacity ?? 0.5;
      g.addColorStop(0, rgba(col(c, e.from, "paper"), alpha));
      g.addColorStop(1, rgba(col(c, e.to, "muted"), alpha));
      x.fillStyle = g;
      x.fillRect(0, 0, c.w, c.h);
      return;
    }
    case "glow": {
      const [u, v] = e.at ?? [0.5, 0.4];
      glow(x, u * c.w, v * c.h, (e.radius ?? 0.6) * short, col(c, e.color, "accent"), e.opacity ?? 0.25, c);
      return;
    }
    case "lines": {
      const a = ((e.angle ?? 0) * Math.PI) / 180;
      const gap = e.gap ?? 24;
      const reach = Math.hypot(c.w, c.h);
      const [ux, uy, nx, ny] = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a)];
      x.strokeStyle = rgba(col(c, e.color, "muted"), e.opacity ?? 0.15);
      x.lineWidth = e.width ?? 1;
      for (let k = -reach / 2; k <= reach / 2; k += gap) {
        const [px, py] = [c.w / 2 + nx * k, c.h / 2 + ny * k];
        line(x, px - ux * reach, py - uy * reach, px + ux * reach, py + uy * reach);
      }
      return;
    }
    case "flow": {
      const noise = createNoise2D(r.fork("noise"));
      const scale = e.scale ?? 0.003;
      const turn = ((e.angle ?? 0) * Math.PI) / 180;
      const color = col(c, e.color, "muted");
      const alpha = e.opacity ?? 0.08;
      x.lineWidth = 1.1;
      for (let i = 0; i < (e.count ?? 600); i++) {
        let a = r() * c.w;
        let b = r() * c.h;
        x.strokeStyle = rgba(color, alpha * (0.5 + r() * 0.5));
        x.beginPath();
        x.moveTo(a, b);
        for (let s = 0; s < (e.length ?? 24); s++) {
          const an = noise(a * scale, b * scale) * Math.PI * 2 + turn;
          a += Math.cos(an) * 8;
          b += Math.sin(an) * 8;
          x.lineTo(a, b);
        }
        x.stroke();
      }
      return;
    }
    case "rings": {
      const [u, v] = e.at ?? [0.5, 0.5];
      const n = e.count ?? 12;
      const gap = e.gap ?? 40;
      const hours = c.hours ?? [];
      const max = Math.max(1, ...hours);
      const color = col(c, e.color, "muted");
      const alpha = e.opacity ?? 0.2;
      for (let i = 0; i < n; i++) {
        const heat = e.byHours && hours.length ? (hours[i % hours.length] ?? 0) / max : 0.5;
        x.strokeStyle = rgba(color, alpha * (0.4 + heat * 0.6));
        x.lineWidth = 1 + heat * 4;
        x.beginPath();
        x.arc(u * c.w, v * c.h, gap * (i + 1), 0, Math.PI * 2);
        x.stroke();
      }
      return;
    }
    case "dots": {
      const gap = e.gap ?? 30;
      const jitter = (e.jitter ?? 0) * gap;
      x.fillStyle = rgba(col(c, e.color, "muted"), e.opacity ?? 0.3);
      for (let gy = gap / 2; gy < c.h; gy += gap)
        for (let gx = gap / 2; gx < c.w; gx += gap) {
          x.beginPath();
          x.arc(gx + (r() - 0.5) * jitter, gy + (r() - 0.5) * jitter, e.radius ?? 1.5, 0, Math.PI * 2);
          x.fill();
        }
      return;
    }
    case "grid": {
      const cell = e.cell ?? 75;
      const m = e.margin ?? 36;
      x.strokeStyle = rgba(col(c, e.color, "muted"), e.opacity ?? 0.12);
      x.lineWidth = 1;
      for (let gx = m; gx <= c.w - m; gx += cell) line(x, gx, m, gx, c.h - m);
      for (let gy = m; gy <= c.h - m; gy += cell) line(x, m, gy, c.w - m, gy);
      return;
    }
    case "noise": {
      const n = Math.round(14000 * (e.amount ?? 0.5) * 2 * areaScale(c));
      for (let i = 0; i < n; i++) {
        x.fillStyle = r() < 0.5 ? "rgba(0,0,0,.03)" : "rgba(255,255,255,.06)";
        x.fillRect(r() * c.w, r() * c.h, 1.4, 1.4);
      }
      return;
    }
  }
}

type Params<G extends Background["generator"]> =
  Extract<Background, { generator: G }> extends { params: infer P } ? P : never;

const GENERATORS = {
  "plain@1"(x: Ctx, _p: Params<"plain@1">, c: BackgroundContext, r: Random) {
    fillPaper(x, c);
    grain(x, c, r);
  },
  "inkflow@1"(x: Ctx, p: Params<"inkflow@1">, c: BackgroundContext, r: Random) {
    const tint = p.tint ?? c.theme.muted;
    const density = p.density ?? 0.6;
    const noise = createNoise2D(r.fork("noise"));
    fillPaper(x, c);
    for (let i = 0; i < 6; i++)
      glow(x, r() * c.w, r() * c.h, 220 + r() * 320, tint, 0.06 + r() * 0.09 * density, c);
    x.lineWidth = 1.1;
    const lines = Math.round(1400 * density * areaScale(c));
    const flow = ((p.flow ?? 0) * Math.PI) / 180;
    for (let i = 0; i < lines; i++) {
      let a = r() * c.w;
      let b = r() * c.h;
      x.strokeStyle = rgba(tint, 0.04 + r() * 0.04);
      x.beginPath();
      x.moveTo(a, b);
      for (let s = 0; s < 24; s++) {
        const an = noise(a * 0.003, b * 0.003) * Math.PI * 2 + flow;
        a += Math.cos(an) * 8;
        b += Math.sin(an) * 8;
        x.lineTo(a, b);
      }
      x.stroke();
    }
    if (p.inkFrom && c.inkStrokes) {
      x.save();
      x.translate(c.w * (0.12 + r() * 0.3), c.h * (0.25 + r() * 0.3));
      x.scale(2.6, 2.6);
      x.globalAlpha = 0.045;
      x.strokeStyle = tint;
      x.lineCap = "round";
      x.lineWidth = 14;
      for (const st of normalize(decode(c.inkStrokes))) {
        x.beginPath();
        st.forEach((q, i) => {
          if (i) x.lineTo(q.x, q.y);
          else x.moveTo(q.x, q.y);
        });
        x.stroke();
      }
      x.restore();
    }
    grain(x, c, r);
  },
  "ripple@1"(x: Ctx, p: Params<"ripple@1">, c: BackgroundContext, r: Random) {
    const tint = p.tint ?? c.theme.muted;
    const [u, v] = p.center ?? [0.8, 0.85];
    const cx = u * c.w;
    const cy = v * c.h;
    const hours = c.hours ?? Array.from({ length: 24 }, () => 1);
    const max = Math.max(1, ...hours);
    const step = Math.hypot(c.w, c.h) / 26;
    fillPaper(x, c);
    hours.forEach((n, i) => {
      x.strokeStyle = rgba(tint, 0.05 + (n / max) * 0.16);
      x.lineWidth = 1 + (n / max) * 5;
      x.beginPath();
      x.arc(cx, cy, step * (i + 1), 0, Math.PI * 2);
      x.stroke();
    });
    glow(x, cx, cy, 500, tint, 0.12, c);
    grain(x, c, r);
  },
  "grain@1"(x: Ctx, p: Params<"grain@1">, c: BackgroundContext, r: Random) {
    const tint = p.tint ?? c.theme.muted;
    const g = p.grid ?? 75;
    fillPaper(x, c);
    x.strokeStyle = rgba(tint, 0.12);
    x.lineWidth = 1;
    for (let gx = 36; gx <= c.w - 36; gx += g) {
      x.beginPath();
      x.moveTo(gx, 36);
      x.lineTo(gx, c.h - 36);
      x.stroke();
    }
    for (let gy = 36; gy <= c.h - 36; gy += g) {
      x.beginPath();
      x.moveTo(36, gy);
      x.lineTo(c.w - 36, gy);
      x.stroke();
    }
    grain(x, c, r);
  },
  "stars@1"(x: Ctx, p: Params<"stars@1">, c: BackgroundContext, r: Random) {
    const tint = p.tint ?? "#3b4a63";
    fillPaper(x, c);
    glow(x, c.w * 0.7, c.h * 0.25, c.w * 0.9, tint, 0.55, c);
    const n = c.contributors ?? 300;
    for (let i = 0; i < n; i++) {
      x.fillStyle = rgba(c.theme.ink, 0.15 + r() * 0.5);
      x.beginPath();
      x.arc(r() * c.w, r() * c.h, 0.4 + r() * 1.8, 0, Math.PI * 2);
      x.fill();
    }
    grain(x, c, r);
  },
  "recipe@1"(x: Ctx, p: Params<"recipe@1">, c: BackgroundContext, r: Random) {
    fillPaper(x, c);
    p.layers.forEach((e, i) => {
      drawElement(x, e, c, r.fork(String(i)));
    });
  },
} as const;

/**
 * Paint a background onto a `w x h` context. Deterministic per seed. Custom backgrounds are images
 * and are drawn by the caller; here only the paper is filled for them.
 */
export function drawBackground(x: Ctx, bg: Background, c: BackgroundContext): void {
  const r = createRandom(c.seed).fork("background");
  if (bg.generator === "custom") {
    fillPaper(x, c);
    return;
  }
  const draw = GENERATORS[bg.generator] as (x: Ctx, p: unknown, c: BackgroundContext, r: Random) => void;
  draw(x, bg.params, c, r);
}
