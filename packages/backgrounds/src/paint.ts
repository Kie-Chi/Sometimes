import type { Random } from "@sometimes/seed";
import type { EncodedStrokes, RecipeElement, Theme } from "@sometimes/spec";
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

export const rgba = (hex: string, a: number) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
};

export const areaScale = (c: BackgroundContext) => (c.w * c.h) / (900 * 1500);

export function fillPaper(x: Ctx, c: BackgroundContext) {
  x.fillStyle = c.theme.paper;
  x.fillRect(0, 0, c.w, c.h);
}

export function grain(x: Ctx, c: BackgroundContext, r: Random) {
  const n = Math.round(14000 * areaScale(c));
  for (let i = 0; i < n; i++) {
    x.fillStyle = r() < 0.5 ? "rgba(0,0,0,.03)" : "rgba(255,255,255,.06)";
    x.fillRect(r() * c.w, r() * c.h, 1.4, 1.4);
  }
}

export function glow(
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
export function drawElement(x: Ctx, e: RecipeElement, c: BackgroundContext, r: Random) {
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
