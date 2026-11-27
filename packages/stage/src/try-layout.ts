import { type LintInput, type LintLayer, type LintResult, lint } from "@sometimes/lint";
import type { Dataset } from "@sometimes/spec";
import { LIMITS } from "@sometimes/spec";
import { type Assembled, assemble } from "./assemble";
import { domEnv } from "./dom-env";
import { type FontSources, fontSet } from "./fonts";
import { render, type StageHandle } from "./render";

export const MAX_ROUNDS = LIMITS.composeRounds;

export type TryLayoutResult =
  | (Pick<LintResult, "ok" | "issues"> & {
      metrics: {
        textBoxes: Record<string, [number, number, number, number]>;
        fitSizes: Record<string, number>;
        contrast: Record<string, number>;
        similarity: { max: number; to: string };
        coverage: Assembled["coverage"];
      };
      previewsLeft: number;
      roundsLeft: number;
      /** Set when a preview was asked for and still allowed; the stage stays annotated. */
      preview?: true;
      error?: "PREVIEW_EXHAUSTED";
      lint: LintResult;
      assembled: Assembled;
      handle: StageHandle;
    })
  | {
      ok: false;
      error: "ROUNDS_EXHAUSTED" | "INVALID_DOC";
      issues: { rule: string; layer: string; detail: string }[];
    };

/**
 * One composer session for an edition (03 §3): up to 4 try_layout rounds, at most 3 with previews.
 * Renders into `container` with the same stage readers see, then lints the measured result.
 */
export function createSession(
  ds: Dataset,
  opts: { container: HTMLElement; width?: number; recent?: LintInput["recent"]; fonts?: FontSources },
) {
  const env = domEnv(fontSet(opts.fonts));
  let rounds = 0;
  let previews = 0;
  return {
    get previewsLeft() {
      return LIMITS.previews - previews;
    },
    get roundsLeft() {
      return MAX_ROUNDS - rounds;
    },
    tryLayout(
      doc: unknown,
      { preview = false, customSrc }: { preview?: boolean; customSrc?: Record<string, string> } = {},
    ): TryLayoutResult {
      if (rounds >= MAX_ROUNDS) return { ok: false, error: "ROUNDS_EXHAUSTED", issues: [] };
      rounds++;
      let assembled: Assembled;
      try {
        assembled = assemble(doc as never, ds, {
          ...env,
          ...(customSrc ? { customSrc } : {}),
          ...(opts.fonts ? { fonts: opts.fonts } : {}),
        });
      } catch (e) {
        const zi = (e as { issues?: { path: PropertyKey[]; message: string }[] }).issues;
        return {
          ok: false,
          error: "INVALID_DOC",
          issues: (zi ?? [{ path: [], message: String(e) }]).map((i) => ({
            rule: "schema",
            layer: i.path.join("."),
            detail: i.message,
          })),
        };
      }
      const handle = render(opts.container, assembled.input, { width: opts.width ?? 450 });
      const measured = handle.measure();
      const contrast = handle.sampleContrast();
      const c = (doc as { layers?: { id: string; svg?: string }[] }).layers ?? [];
      const layers: LintLayer[] = assembled.input.layers.map((l) => {
        const svg = c.find((x) => x.id === l.id)?.svg;
        return {
          id: l.id,
          type: l.type,
          box: l.box,
          props: l.props,
          ...(svg ? { bytes: new Blob([svg]).size } : {}),
        };
      });
      const res = lint({
        canvas: assembled.input.canvas,
        layers,
        measured,
        contrast,
        coverage: assembled.coverage,
        hasSentences: ds.headline.length > 0,
        fonts: Object.keys(handle.fontUsage()),
        ...(opts.recent ? { recent: opts.recent } : {}),
      });
      const allowed = preview && previews < LIMITS.previews;
      if (allowed) previews++;
      handle.annotate(allowed);
      return {
        ok: res.ok,
        issues: res.issues,
        metrics: {
          textBoxes: Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, v.box])),
          fitSizes: Object.fromEntries(
            Object.entries(measured).flatMap(([k, v]) => (v.fs ? [[k, v.fs]] : [])),
          ),
          contrast,
          similarity: { max: res.maxSimilarity, to: res.similarTo },
          coverage: assembled.coverage,
        },
        previewsLeft: LIMITS.previews - previews,
        roundsLeft: MAX_ROUNDS - rounds,
        ...(allowed ? { preview: true as const } : {}),
        ...(preview && !allowed ? { error: "PREVIEW_EXHAUSTED" as const } : {}),
        lint: res,
        assembled,
        handle,
      };
    },
  };
}
