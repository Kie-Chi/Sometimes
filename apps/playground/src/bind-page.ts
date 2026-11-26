import { type Dataset, makeDataset } from "@sometimes/fixtures";
import type { LintInput } from "@sometimes/lint";
import { createSession } from "@sometimes/stage";

/** Edition settings the binder passes with every run. */
export interface BindConfig {
  date: string;
  n: number;
  headline: { text: string; src: string }[] | null;
  recent: NonNullable<LintInput["recent"]>;
}

const cache = new Map<string, Dataset>();
function dataset(cfg: BindConfig): Dataset {
  const key = `${cfg.date}|${cfg.n}`;
  let ds = cache.get(key);
  if (!ds) {
    ds = makeDataset(cfg.n, { date: cfg.date });
    cache.set(key, ds);
  }
  const headline = cfg.headline ?? [];
  const used = new Set(headline.map((h) => h.src));
  // Sentences outside today's headline go to the micro-text fields (FR-CL-7, L8).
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
const container = document.querySelector<HTMLElement>("#stage")!;
(window as unknown as { __bind: unknown }).__bind = {
  async run(cfg: BindConfig, doc: unknown, opts: { preview: boolean; customSrc: Record<string, string> }) {
    await document.fonts.ready;
    // Decode custom images first so the stage can paint and sample them synchronously.
    await Promise.all(
      Object.values(opts.customSrc).map((src) => {
        const img = new Image();
        img.src = src;
        return img.decode().catch(() => {});
      }),
    );
    const res = createSession(dataset(cfg), { container, width: 900, recent: cfg.recent }).tryLayout(
      doc,
      opts,
    );
    if (!("lint" in res)) return { ok: false, issues: res.issues };
    return {
      ok: res.ok,
      issues: res.issues,
      metrics: res.metrics,
      stage: res.assembled.input,
    };
  },
};
document.body.dataset.ready = "1";
