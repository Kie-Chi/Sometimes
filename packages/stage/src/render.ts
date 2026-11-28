import { type Ctx as BgCtx, drawBackground } from "@sometimes/backgrounds";
import type { FontId } from "@sometimes/spec";
import { SIZE_TOKENS, TEXT_TYPES } from "@sometimes/spec";
import { DEFAULT_SIZE, RENDERERS, rgba } from "./components";
import { fontSet, fontUsage } from "./fonts";
import type { StageInput, StageLayer } from "./types";

export interface Measured {
  /** Rendered content bounds in canvas px. */
  box: [number, number, number, number];
  /** Resolved font size for `fit` layers. */
  fs?: number;
  /** Fields: bounds of the words and glyphs only (dots are texture). */
  core?: [number, number, number, number];
  /** The layer shows the accent color. */
  accent?: boolean;
  /** Runs of digits in its text. */
  digits?: number;
  /** Words (text items) in a field. */
  words?: number;
}

export interface StageHandle {
  wrap: HTMLDivElement;
  stage: HTMLDivElement;
  /** Content bounds and fit sizes of every layer. */
  measure(): Record<string, Measured>;
  /** Worst WCAG contrast of each text layer's color against the background under its box. */
  sampleContrast(): Record<string, number>;
  /** Zoom to and ring every element carrying this fragment id. */
  locate(src: string, zoom?: number): boolean;
  clear(): void;
  annotate(on: boolean): void;
  /** Resolves once the edition's fonts have loaded (and `fit` sizes were re-measured with them). */
  ready: Promise<void>;
  /** Characters drawn with each registered font: what the edition's font subsets must keep. */
  fontUsage(): Partial<Record<FontId, string>>;
}

const TEXTY = new Set<string>(TEXT_TYPES);
/** Half-size in canvas pixels of the patch averaged per contrast sample. */
const PATCH = 4;
let UID = 0;

const sizeOf = (l: StageLayer): number | "fit" => {
  const s = l.props.size ?? DEFAULT_SIZE[l.type];
  if (s === "fit") return "fit";
  if (typeof s === "number") return s;
  return SIZE_TOKENS[s as keyof typeof SIZE_TOKENS] ?? 40;
};

/** Whether the layer's content spills out of its box (scrollable overflow ignores glyph ink overhang). */
function overflows(el: HTMLElement): boolean {
  return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
}

const lum = (r: number, g: number, b: number) => {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const hexLum = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return lum(n >> 16, (n >> 8) & 255, n & 255);
};
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Render a page into `container`, scaled to `width` css px. */
export function render(
  container: HTMLElement,
  input: StageInput,
  opts: { width?: number } = {},
): StageHandle {
  const { canvas, theme: C } = input;
  const width = opts.width ?? 450;
  const sc = width / canvas.w;
  const fonts = fontSet(input.fonts);
  const uid = `s${UID++}`;
  container.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "sm-wrap";
  wrap.style.cssText = `position:relative;overflow:hidden;width:${width}px;height:${canvas.h * sc}px;background:${C.paper}`;
  const stage = document.createElement("div");
  stage.className = "sm-stage";
  stage.style.cssText = `position:absolute;left:0;top:0;width:${canvas.w}px;height:${canvas.h}px;transform-origin:0 0;transform:scale(${sc});transition:transform .7s cubic-bezier(.2,.8,.2,1);color:${C.ink};font-family:${fonts.stack(undefined, "text")}`;

  const cv = document.createElement("canvas");
  const k = Math.min(2, (window.devicePixelRatio || 1) * sc * 1.2);
  cv.width = Math.round(canvas.w * k);
  cv.height = Math.round(canvas.h * k);
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  const x = cv.getContext("2d")!;
  x.scale(k, k);
  const firstInk = Object.values(input.data.inks)[0]?.items[0];
  drawBackground(x as BgCtx, input.background, {
    w: canvas.w,
    h: canvas.h,
    theme: C,
    seed: input.seed,
    hours: input.data.hours,
    contributors: input.data.stats.contributors,
    ...(firstInk ? { inkStrokes: firstInk } : {}),
  });
  if (input.background.generator === "custom") {
    // A rasterized custom background is painted onto the same canvas, so contrast sampling sees it.
    const img = new Image();
    const paint = () => x.drawImage(img, 0, 0, canvas.w, canvas.h);
    img.src = input.background.src;
    if (img.complete && img.naturalWidth) paint();
    else img.onload = paint;
  }
  stage.appendChild(cv);
  wrap.appendChild(stage);
  container.appendChild(wrap);

  const ctx = { theme: C, data: input.data, uid, font: fonts.stack };
  const fits: HTMLElement[] = [];
  for (const l of input.layers) {
    const p = l.props;
    const el = document.createElement("div");
    el.className = "sm-layer";
    el.dataset.id = l.id;
    el.dataset.type = l.type;
    const [a, b, w, h] = l.box;
    const color = (C as unknown as Record<string, string>)[String(p.color ?? "ink")] ?? C.ink;
    el.style.cssText = `position:absolute;left:${a}px;top:${b}px;width:${w}px;height:${h}px;color:${color}${p.opacity != null ? `;opacity:${p.opacity}` : ""}${p.rotate ? `;transform:rotate(${p.rotate}deg)` : ""}${p.blend ? `;mix-blend-mode:${p.blend}` : ""}`;
    const size = sizeOf(l);
    el.style.setProperty("--fs", `${size === "fit" ? 40 : size}px`);
    if (size === "fit") fits.push(el);
    el.innerHTML = RENDERERS[l.type]?.(l, ctx) ?? "";
    stage.appendChild(el);
  }
  // size "fit": largest size (step 0.92) whose content stays inside the box; the floor is left to lint (L4).
  const fit = () => {
    for (const el of fits) {
      let s = 360;
      for (; s > 12; s = Math.floor(s * 0.92)) {
        el.style.setProperty("--fs", `${s}px`);
        if (!overflows(el)) break;
      }
      el.dataset.fs = String(s);
    }
  };
  fit();
  // Fonts still loading: measure again with the real faces, as the binder did.
  const ready = fonts.loaded
    ? Promise.resolve()
    : fonts.ready.then(() => (wrap.isConnected ? fit() : undefined));
  const report = document.createElement("a");
  report.textContent = "举报";
  report.className = "sm-report";
  report.style.cssText = `position:absolute;right:6px;bottom:4px;font:10px sans-serif;color:${C.muted};opacity:.75;text-decoration:underline;cursor:pointer;z-index:3`;
  wrap.appendChild(report);

  let rings: HTMLElement[] = [];
  const clear = () => {
    for (const r of rings) r.remove();
    rings = [];
    stage.style.transform = `scale(${sc})`;
  };
  const toCanvas = (r: DOMRect) => {
    const sr = stage.getBoundingClientRect();
    const cur = sr.width / canvas.w;
    return [(r.left - sr.left) / cur, (r.top - sr.top) / cur, r.width / cur, r.height / cur] as [
      number,
      number,
      number,
      number,
    ];
  };
  /** Background plus loaded custom graphics: what text may sit on besides fields (L5). */
  function backdrop(): CanvasRenderingContext2D {
    const customs = input.layers.filter((l) => l.type === "custom");
    if (!customs.length) return x;
    const off = document.createElement("canvas");
    off.width = cv.width;
    off.height = cv.height;
    const o = off.getContext("2d")!;
    o.drawImage(cv, 0, 0);
    o.scale(k, k);
    for (const l of customs) {
      const img = stage.querySelector<HTMLImageElement>(`.sm-layer[data-id="${l.id}"] img`);
      if (!img?.complete || !img.naturalWidth) continue;
      o.globalAlpha = Number(l.props.opacity ?? 1);
      const [bx, by, bw, bh] = l.box;
      o.drawImage(img, bx, by, bw, bh);
    }
    return o;
  }

  return {
    wrap,
    stage,
    clear,
    ready,
    fontUsage: () => fontUsage(stage),
    locate(src, zoom = 1.9) {
      clear();
      const els = [...stage.querySelectorAll<Element>(`[data-src~="${CSS.escape(src)}"]`)];
      if (!els.length) return false;
      let cx = 0;
      let cy = 0;
      for (const el of els) {
        const [bx, by, bw, bh] = toCanvas(el.getBoundingClientRect());
        const ring = document.createElement("div");
        ring.className = "sm-ring";
        ring.style.cssText = `position:absolute;left:${bx - 14}px;top:${by - 14}px;width:${bw + 28}px;height:${bh + 28}px;border:5px solid ${C.accent};border-radius:18px;box-shadow:0 0 0 9999px ${rgba(C.paper, 0.55)};pointer-events:none;z-index:4`;
        stage.appendChild(ring);
        rings.push(ring);
        cx += bx + bw / 2;
        cy += by + bh / 2;
      }
      cx /= els.length;
      cy /= els.length;
      const s = sc * zoom;
      const vh = canvas.h * sc;
      const tx = Math.min(0, Math.max(width - canvas.w * s, width / 2 - cx * s));
      const ty = Math.min(0, Math.max(vh - canvas.h * s, vh / 2 - cy * s));
      stage.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
      return true;
    },
    annotate(on) {
      for (const el of stage.querySelectorAll<HTMLElement>(".sm-layer")) {
        const col = TEXTY.has(el.dataset.type!) ? "#2b5d8a" : "#c8402a";
        el.style.outline = on ? `3px dashed ${col}` : "";
        el.style.outlineOffset = "-2px";
        let tag = el.querySelector<HTMLElement>(":scope>.sm-tag");
        if (on && !tag) {
          tag = document.createElement("div");
          tag.className = "sm-tag";
          tag.textContent = `${el.dataset.id} · ${el.dataset.type}${el.dataset.fs ? ` · fit ${el.dataset.fs}` : ""}`;
          tag.style.cssText = `position:absolute;left:0;top:0;font:600 22px/1.3 sans-serif;color:#fff;background:${col};padding:2px 8px;z-index:5;white-space:nowrap;writing-mode:horizontal-tb`;
          el.appendChild(tag);
        }
        if (!on && tag) tag.remove();
      }
    },
    measure() {
      const out: Record<string, Measured> = {};
      for (const el of stage.querySelectorAll<HTMLElement>(".sm-layer")) {
        // Every descendant box and text run, except inside inline SVG: an SVG counts as its own
        // box (its text runs report the font's full line box, far larger than the glyphs).
        const found: DOMRect[] = [];
        const walk = (n: Node) => {
          for (const c of n.childNodes) {
            if (c.nodeType === Node.TEXT_NODE) {
              const r = document.createRange();
              r.selectNodeContents(c);
              found.push(...r.getClientRects());
            } else if (c instanceof Element) {
              found.push(...c.getClientRects());
              if (c.localName !== "svg") walk(c);
            }
          }
        };
        walk(el);
        const rects = found.filter((r) => r.width > 0 && r.height > 0);
        if (!rects.length) continue;
        const x0 = Math.min(...rects.map((r) => r.left));
        const y0 = Math.min(...rects.map((r) => r.top));
        const x1 = Math.max(...rects.map((r) => r.right));
        const y1 = Math.max(...rects.map((r) => r.bottom));
        out[el.dataset.id!] = {
          box: toCanvas(new DOMRect(x0, y0, x1 - x0, y1 - y0)),
          ...(el.dataset.fs ? { fs: Number(el.dataset.fs) } : {}),
          // The date draws its own figure; report that size so lint can rank it (L9).
          ...(el.querySelector<HTMLElement>("[data-fig]")
            ? { fs: Number(el.querySelector<HTMLElement>("[data-fig]")!.dataset.fig) }
            : {}),
        };
        // What the skeleton rules count: the accent color, numbers shown, words in a field.
        const m = out[el.dataset.id!]!;
        if (el.innerHTML.toLowerCase().includes(C.accent.toLowerCase())) m.accent = true;
        const digits = (el.textContent ?? "").match(/\d+/g)?.length ?? 0;
        if (digits) m.digits = digits;
        const words = el.querySelectorAll("text[data-src]").length;
        // Fields always report it: a field of dots only shows 0 words (L11 reads it).
        if (words || input.layers.find((l) => l.id === el.dataset.id)?.type === "field") m.words = words;
        const core = el.querySelector<HTMLElement>("[data-core]")?.dataset.core?.split(",").map(Number);
        const lb = input.layers.find((l) => l.id === el.dataset.id)?.box;
        if (core?.length === 4 && lb)
          out[el.dataset.id!]!.core = [
            lb[0] + core[0]!,
            lb[1] + core[1]!,
            core[2]! - core[0]!,
            core[3]! - core[1]!,
          ];
      }
      return out;
    },
    sampleContrast() {
      const out: Record<string, number> = {};
      const img = backdrop().getImageData(0, 0, cv.width, cv.height).data;
      for (const l of input.layers) {
        if (!TEXTY.has(l.type) || l.type === "ink") continue;
        const color = (C as unknown as Record<string, string>)[String(l.props.color ?? "ink")] ?? C.ink;
        const fg = hexLum(color);
        const [a, b, w, h] = l.box;
        let worst = Number.POSITIVE_INFINITY;
        for (let i = 0; i <= 6; i++)
          for (let j = 0; j <= 6; j++) {
            const px = Math.min(cv.width - 1, Math.max(0, Math.round((a + (w * i) / 6) * k)));
            const py = Math.min(cv.height - 1, Math.max(0, Math.round((b + (h * j) / 6) * k)));
            // Average a small patch so sub-stroke specks (grain, stars) do not count as background.
            let r = 0;
            let g = 0;
            let bl = 0;
            let n = 0;
            for (let dy = -PATCH; dy <= PATCH; dy++)
              for (let dx = -PATCH; dx <= PATCH; dx++) {
                const qx = px + dx;
                const qy = py + dy;
                if (qx < 0 || qy < 0 || qx >= cv.width || qy >= cv.height) continue;
                const o = (qy * cv.width + qx) * 4;
                r += img[o]!;
                g += img[o + 1]!;
                bl += img[o + 2]!;
                n++;
              }
            worst = Math.min(worst, ratio(fg, lum(r / n, g / n, bl / n)));
          }
        out[l.id] = Math.round(worst * 100) / 100;
      }
      return out;
    },
  };
}
