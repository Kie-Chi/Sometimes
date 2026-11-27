import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildBrief, recentEntry } from "@sometimes/brief";
import { type ChatModel, composeOrFallback, pickHeadline, prepareCustoms } from "@sometimes/composer";
import { RECENT_EDITIONS } from "@sometimes/lint";
import type { LayoutSkill } from "@sometimes/presets";
import type { CompositionInput, Dataset, RecentEdition } from "@sometimes/spec";
import { editionFonts, type Stage, stageRunner } from "./stage";

/** Up to 7 published editions before `date`, newest first, read from out/editions. */
export function readRecent(date: string, dir: string): RecentEdition[] {
  let dates: string[] = [];
  try {
    dates = readdirSync(dir).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d < date);
  } catch {
    return [];
  }
  return dates
    .sort()
    .reverse()
    .flatMap((d) => {
      try {
        return [JSON.parse(readFileSync(resolve(dir, d, "fingerprint.json"), "utf8")) as RecentEdition];
      } catch {
        return [];
      }
    })
    .slice(0, RECENT_EDITIONS);
}

export interface BindSummary {
  date: string;
  source: "agent" | "preset";
  presetId?: string;
  headline: "model" | "fallback" | "none";
  rounds: number;
  previews: number;
  issuesPerRound: string[][];
  reason?: string;
  ok: boolean;
  maxSimilarity: number;
  ms: number;
}

/** The stage input as published: the full font files it was drawn with become its own subsets. */
async function withSubsets(stage: Stage, input: unknown, out: string) {
  const { fonts: _full, ...rest } = input as { fonts?: unknown };
  const fonts = await editionFonts(stage, out);
  return Object.keys(fonts).length ? { ...rest, fonts } : rest;
}

/**
 * Bind one edition (02 §5 steps 2–8, simulated): headline, composer loop with fallback, then write
 * brief, headline, rounds log, composition, stage input, story.png and fingerprint to out/editions/<date>/.
 */
export async function bindEdition(opts: {
  date: string;
  n: number;
  /** The edition's data: real fragments on the server, makeDataset in demos. */
  dataset: Dataset;
  model: ChatModel;
  stage: Stage;
  /** Editions directory: this day's artifacts go to <dir>/<date>; recent days are read from it (L7). */
  dir: string;
  /** Style guide and presets (fallback pool, composer examples): loadSkill from @sometimes/presets/node. */
  skill: LayoutSkill;
  log?: (s: string) => void;
}): Promise<BindSummary> {
  const t0 = Date.now();
  const { date, n, model, stage, dir, skill, log = () => {} } = opts;
  const out = resolve(dir, date);
  mkdirSync(out, { recursive: true });
  const ds = opts.dataset;
  const sentences = ds.fragments
    .filter((f) => f.type === "sentence")
    .map((f) => ({ id: f.id, contributor: f.contributor, text: f.text! }));
  log("headline…");
  const head = await pickHeadline({ model, sentences, seed: ds.seed });
  writeFileSync(resolve(out, "headline.json"), `${JSON.stringify(head, null, 2)}\n`);
  log(`headline (${head.source}): ${head.headline?.map((p) => p.text).join(" / ") ?? "—"}`);

  const recent = readRecent(date, dir);
  const brief = buildBrief(ds, { guide: skill.guide, headline: head.headline, recent });
  writeFileSync(resolve(out, "brief.json"), `${JSON.stringify(brief, null, 2)}\n`);
  const runner = stageRunner(stage, {
    date,
    n,
    dataset: ds,
    headline: head.headline,
    recent: recent.map((r) => ({
      name: r.date,
      fingerprint: r.fingerprint,
      ...(r.arrangement ? { arrangement: r.arrangement } : {}),
    })),
  });
  log(`compose (recent ${recent.length})…`);
  const res = await composeOrFallback({ model, brief, runner, presets: skill.presets });
  writeFileSync(resolve(out, "rounds.jsonl"), res.turns.map((t) => JSON.stringify(t)).join("\n") + "\n");

  // Re-render the chosen layout without annotations for the story image.
  const final = await runner.run(res.final.doc, { preview: false, customSrc: res.customSrc });
  writeFileSync(resolve(out, "story.png"), await runner.screenshot());
  writeFileSync(resolve(out, "flip.jpg"), await runner.flip());
  writeFileSync(
    resolve(out, "composition.json"),
    `${JSON.stringify({ source: res.source, presetId: res.presetId, doc: res.final.doc }, null, 2)}\n`,
  );
  writeFileSync(resolve(out, "spec.json"), `${JSON.stringify(await withSubsets(stage, final.stage, out))}\n`);
  writeFileSync(
    resolve(out, "placements.json"),
    `${JSON.stringify((final as { placements?: unknown }).placements ?? [])}\n`,
  );
  const entry = recentEntry(date, res.final.doc, res.presetId);
  writeFileSync(resolve(out, "fingerprint.json"), `${JSON.stringify(entry, null, 2)}\n`);

  const rounds = res.turns.flatMap((t) =>
    t.results
      .filter((r) => r.tool === "try_layout")
      .map((r) => r.result as { issues: { rule: string; layer: string; detail: string }[] }),
  );
  const sim = (final.metrics?.similarity as { max: number } | undefined)?.max ?? 0;
  return {
    date,
    source: res.source,
    ...(res.presetId ? { presetId: res.presetId } : {}),
    headline: head.source,
    rounds: res.rounds,
    previews: res.previews,
    issuesPerRound: rounds.map((r) => r.issues.map((i) => `${i.rule} ${i.layer}: ${i.detail}`)),
    ...(res.reason ? { reason: res.reason } : {}),
    ok: final.ok,
    maxSimilarity: sim,
    ms: Date.now() - t0,
  };
}

/**
 * Re-lay an already chosen composition over changed data (FR-OP-2 retraction): no model, same
 * layout, written as spec.json, story.png and placements.json into `out`.
 */
export async function rerenderEdition(opts: {
  date: string;
  dataset: Dataset;
  doc: CompositionInput;
  headline: { text: string; src: string }[] | null;
  stage: Stage;
  out: string;
}) {
  mkdirSync(opts.out, { recursive: true });
  const { customSrc } = await prepareCustoms(opts.doc);
  const runner = stageRunner(opts.stage, {
    date: opts.date,
    n: opts.dataset.fragments.length,
    dataset: opts.dataset,
    headline: opts.headline,
    recent: [],
  });
  const final = await runner.run(opts.doc, { preview: false, customSrc });
  writeFileSync(resolve(opts.out, "story.png"), await runner.screenshot());
  writeFileSync(resolve(opts.out, "flip.jpg"), await runner.flip());
  writeFileSync(
    resolve(opts.out, "spec.json"),
    `${JSON.stringify(await withSubsets(opts.stage, final.stage, opts.out))}\n`,
  );
  writeFileSync(
    resolve(opts.out, "placements.json"),
    `${JSON.stringify((final as { placements?: unknown }).placements ?? [])}\n`,
  );
  return { ok: final.ok, issues: final.issues };
}
