import type { LintInput } from "@sometimes/lint";
import type { Dataset } from "@sometimes/spec";
import { FONT_IDS, fontFile } from "@sometimes/spec";
import { createSession, fontUsage, preloadFonts, render, type StageInput } from "@sometimes/stage";

/** Full font files, served from the font directory; ones not fetched fall back to local fonts. */
const FONTS = await preloadFonts(
  Object.fromEntries(FONT_IDS.map((id) => [id, `fonts/${fontFile(id, "ttf")}`])),
);

/** Edition settings the binder passes with every run. */
export interface BindConfig {
  date: string;
  n: number;
  dataset: Dataset;
  headline: { text: string; src: string }[] | null;
  recent: NonNullable<LintInput["recent"]>;
}

function dataset(cfg: BindConfig): Dataset {
  const ds = cfg.dataset;
  const headline = cfg.headline ?? [];
  const used = new Set(headline.map((h) => h.src));
  // Sentences outside today's headline become dots in the fragment fields (FR-CL-7, L8).
  const sentences = ds.fragments
    .filter((f) => f.type === "sentence" && !used.has(f.id))
    .map((f) => ({ src: f.id, contributor: f.contributor, text: f.text! }));
  return { ...ds, headline, field: { ...ds.field, sentences } };
}

/**
 * Stage page for the binder (02 §5.1): `window.__bind.run` renders and lints one composition with
 * the same stage readers see. Round and preview budgets are enforced by the composer in Node,
 * so every run uses a fresh session.
 */
/** Where every source fragment landed, per layer, in stage pixels ("find it", FR-RC-1). */
function placements(stage: Element) {
  const origin = stage.getBoundingClientRect();
  const k = 900 / origin.width;
  const out = new Map<string, { src: string; layer: string; box: [number, number, number, number] }>();
  for (const el of stage.querySelectorAll<HTMLElement | SVGElement>("[data-src]")) {
    const layer = el.closest<HTMLElement>(".sm-layer")?.dataset.id;
    const r = el.getBoundingClientRect();
    if (!layer || !r.width) continue;
    const box: [number, number, number, number] = [
      (r.left - origin.left) * k,
      (r.top - origin.top) * k,
      (r.right - origin.left) * k,
      (r.bottom - origin.top) * k,
    ];
    for (const src of (el.dataset.src ?? "").split(" ").filter(Boolean)) {
      const key = `${src}|${layer}`;
      const p = out.get(key);
      if (p)
        p.box = [
          Math.min(p.box[0], box[0]),
          Math.min(p.box[1], box[1]),
          Math.max(p.box[2], box[2]),
          Math.max(p.box[3], box[3]),
        ];
      else out.set(key, { src, layer, box });
    }
  }
  return [...out.values()].map(({ src, layer, box: [x0, y0, x1, y1] }) => ({
    src,
    layer,
    bbox: [Math.round(x0), Math.round(y0), Math.round(x1 - x0), Math.round(y1 - y0)],
  }));
}

const container = document.querySelector<HTMLElement>("#stage")!;
(window as unknown as { __bind: unknown }).__bind = {
  async run(cfg: BindConfig, doc: unknown, opts: { preview: boolean; customSrc: Record<string, string> }) {
    await document.fonts.ready;
    // Decode custom images first so the stage can paint and sample them synchronously (L5). The
    // decoded images are kept alive until the layout is linted, or the browser may drop them and
    // the stage's copies would still be loading when sampled.
    const decoded = Object.values(opts.customSrc).map((src) => {
      const img = new Image();
      img.src = src;
      return img;
    });
    await Promise.all(decoded.map((img) => img.decode().catch(() => {})));
    const res = createSession(dataset(cfg), {
      container,
      width: 900,
      recent: cfg.recent,
      fonts: FONTS,
    }).tryLayout(doc, opts);
    // A custom graphic still loading would be left out of the L5 contrast check without notice.
    const pending = Object.keys(opts.customSrc).filter((id) =>
      [...container.querySelectorAll<HTMLImageElement>(`.sm-layer[data-id="${CSS.escape(id)}"] img`)].some(
        (img) => !img.complete,
      ),
    );
    if (pending.length) throw new Error(`custom graphics not decoded before lint: ${pending.join(", ")}`);
    if (!("lint" in res)) return { ok: false, issues: res.issues };
    const stage = container.querySelector(".sm-stage")!;
    return {
      ok: res.ok,
      issues: res.issues,
      metrics: res.metrics,
      stage: res.assembled.input,
      placements: placements(stage),
    };
  },
  /** Draw a stored page spec as readers see it, without linting (examples, re-checks). */
  async render(spec: StageInput) {
    await render(container, spec, { width: 900 }).ready;
    await document.fonts.ready;
    await Promise.all([...container.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));
  },
  /** Characters drawn with each font on the current page (for the edition's font subsets). */
  fontUsage: () => fontUsage(container.querySelector(".sm-stage")!),
  /** Font ids whose full files loaded. */
  fonts: () => Object.keys(FONTS),
};
document.body.dataset.ready = "1";
