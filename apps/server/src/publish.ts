import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { addDays, almanac, dateLabels } from "@sometimes/almanac";
import type { BindSummary, Stage } from "@sometimes/binder";
import { bindEdition, rerenderEdition } from "@sometimes/binder";
import type { ChatModel } from "@sometimes/composer";
import type { LayoutSkill } from "@sometimes/presets";
import { and, desc, eq, isNull } from "drizzle-orm";
import { type Clock, systemClock } from "./clock";
import { cellSrc, datasetFrom, fragmentOf } from "./dataset";
import type { Db } from "./db";
import { bindingRuns, compositions, editions, fragments, opsActions, placements } from "./db/schema";
import { ensureEdition } from "./lifecycle";
import { bankQuestion } from "./questions";
import type { Storage } from "./storage";

export interface BindDeps {
  db: Db;
  storage: Storage;
  model: ChatModel;
  /** Style guide, fallback pool and the editor's examples, loaded once from LAYOUT_SKILL_DIR. */
  skill: LayoutSkill;
  /** Shared Playwright stage (opened once per worker). */
  stage: () => Promise<Stage>;
  /** Working directory for binding artifacts; recent fingerprints are read from here (L7). */
  workDir: string;
  modelName?: string;
  /** Publication timestamps (virtual in simulations). */
  clock?: Clock;
}

type Placement = { src: string; layer: string; bbox: number[] };
type Row = typeof fragments.$inferSelect;
type Headline = { text: string; src: string }[] | null;

const reviewed = (date: string) =>
  and(eq(fragments.editionDate, date), eq(fragments.moderation, "pass"), isNull(fragments.deletedAt));

async function editionDataset(db: Db, date: string, editor: LayoutSkill["editor"]) {
  const ed = await ensureEdition(db, date);
  const rows = await db.query.fragments.findMany({ where: reviewed(date), orderBy: fragments.receivedAt });
  const next = await ensureEdition(db, addDays(date, 1));
  const ds = datasetFrom(date, ed.seed, rows, {
    question: next.questionText ?? bankQuestion(next.no),
    ...editor,
  });
  return { ed, rows, next, ds };
}

/** Store one revision's artifacts and place its fragments (shared by binding and retraction). */
async function storeRevision(deps: { storage: Storage }, dir: string, key: string, rows: Row[]) {
  const read = (f: string) => readFileSync(resolve(dir, f));
  // Font subsets sit beside the spec, which names them by relative path.
  const fonts: Record<string, string> = JSON.parse(read("spec.json").toString("utf8")).fonts ?? {};
  for (const f of ["spec.json", "story.png", "flip.jpg", ...Object.values(fonts)])
    await deps.storage.put(`${key}/${f}`, read(f));
  const found: Placement[] = JSON.parse(read("placements.json").toString("utf8"));
  const ids = new Set(
    rows.flatMap((r) =>
      r.type === "handwriting" ? (r.cells ?? []).map((_, i) => cellSrc(r.id, i)) : [r.id],
    ),
  );
  const seen = new Set<string>();
  return found
    .filter((p) => ids.has(p.src))
    .map((p) => ({ fragmentId: fragmentOf(p.src), layerId: p.layer, bbox: p.bbox }))
    .filter((p) => !seen.has(`${p.fragmentId}|${p.layerId}`) && seen.add(`${p.fragmentId}|${p.layerId}`));
}

/** Bind and publish one edition (02 §5): freeze, compose, render, then publish revision n+1. */
export async function bindAndPublish(deps: BindDeps, date: string): Promise<BindSummary | null> {
  const { db } = deps;
  const ed = await ensureEdition(db, date);
  if (ed.state === "published") return null;
  const rows = await db.query.fragments.findMany({
    where: and(
      eq(fragments.editionDate, date),
      eq(fragments.moderation, "pass"),
      isNull(fragments.deletedAt),
    ),
    orderBy: fragments.receivedAt,
  });
  const next = await ensureEdition(db, addDays(date, 1));
  const ds = datasetFrom(date, ed.seed, rows, {
    question: next.questionText ?? bankQuestion(next.no),
    ...deps.skill.editor,
  });
  await db
    .insert(bindingRuns)
    .values({ editionDate: date, step: "bind", status: "started", input: { fragments: rows.length } });
  let summary: BindSummary;
  try {
    summary = await bindEdition({
      date,
      n: rows.length,
      dataset: ds,
      model: deps.model,
      stage: await deps.stage(),
      dir: deps.workDir,
      skill: deps.skill,
    });
  } catch (e) {
    await db
      .insert(bindingRuns)
      .values({ editionDate: date, step: "bind", status: "failed", output: { error: String(e) } });
    throw e;
  }
  const dir = resolve(deps.workDir, date);
  const read = (f: string) => readFileSync(resolve(dir, f));
  const json = (f: string) => JSON.parse(read(f).toString("utf8"));
  const composition = json("composition.json");
  const headline: Headline = json("headline.json").headline ?? null;
  const rev = ed.revision + 1;
  const key = `editions/${date}/r${rev}`;
  const placed = await storeRevision(deps, dir, key, rows);
  await deps.storage.put(`${key}/composition.json`, read("composition.json"));
  const question = composition.doc?.layers?.find((l: { type: string }) => l.type === "question")?.props
    ?.text as string | undefined;
  await db.transaction(async (tx) => {
    const values = placed.map((p) => ({ ...p, editionDate: date, revision: rev }));
    if (values.length) await tx.insert(placements).values(values);
    await tx.insert(compositions).values({
      editionDate: date,
      revision: rev,
      doc: composition.doc,
      lint: { issuesPerRound: summary.issuesPerRound, ok: summary.ok },
      fingerprint: json("fingerprint.json"),
      chosen: true,
    });
    await tx
      .update(editions)
      .set({
        state: "published",
        revision: rev,
        specPath: `${key}/spec.json`,
        compositionSource: summary.source,
        publishedAt: (deps.clock ?? systemClock).now(),
      })
      .where(eq(editions.date, date));
    // The editor's question becomes the next edition's question (FR-CL-10).
    if (question)
      await tx.update(editions).set({ questionText: question }).where(eq(editions.date, next.date));
    await tx.insert(bindingRuns).values({
      editionDate: date,
      step: "publish",
      status: "ok",
      output: { ...summary, revision: rev, placements: values.length, headline },
      model: deps.modelName ?? null,
    });
  });
  return summary;
}

/** Closed page at the hard deadline (FR-LC-2): skeleton, stats and a fixed line, no composition. */
export async function publishClosed(db: Db, storage: Storage, date: string, clock: Clock = systemClock) {
  const ed = await ensureEdition(db, date);
  if (ed.state === "published") return false;
  const rows = await db.query.fragments.findMany({
    where: and(
      eq(fragments.editionDate, date),
      eq(fragments.moderation, "pass"),
      isNull(fragments.deletedAt),
    ),
  });
  const rev = ed.revision + 1;
  const key = `editions/${date}/r${rev}/closed.json`;
  const body = {
    closed: true,
    date,
    no: ed.no,
    almanac: almanac(date),
    labels: dateLabels(date),
    stats: { fragments: rows.length, contributors: new Set(rows.map((r) => r.deviceId)).size },
    message: "今天编辑部休刊，碎片都还在。",
  };
  await storage.put(key, JSON.stringify(body));
  await db
    .update(editions)
    .set({
      state: "published",
      revision: rev,
      specPath: key,
      compositionSource: "closed",
      publishedAt: clock.now(),
    })
    .where(eq(editions.date, date));
  await db
    .insert(bindingRuns)
    .values({ editionDate: date, step: "closed", status: "ok", output: { revision: rev } });
  return true;
}

type Doc = { layers: { type: string; props?: { role?: string; text?: string } }[] };

/** Editor-written text layers quoting a retracted fragment: notes are rewritten, others dropped. */
function scrubText(doc: Doc, text: string, note: string): Doc {
  if (!text) return doc;
  return {
    ...doc,
    layers: doc.layers.flatMap((l) => {
      if (l.type !== "text" || !l.props?.text?.includes(text)) return [l];
      return l.props.role === "note" ? [{ ...l, props: { ...l.props, text: note } }] : [];
    }),
  };
}

/**
 * Retract a fragment from a published edition (FR-OP-2): re-lay the chosen composition without it,
 * publish revision n+1, switch the pointer and record the action.
 */
export async function retract(
  deps: Pick<BindDeps, "db" | "storage" | "stage" | "workDir" | "skill">,
  date: string,
  fragmentId: string,
  note: string,
) {
  const { db } = deps;
  const ed = await ensureEdition(db, date);
  if (ed.state !== "published" || ed.compositionSource === "closed")
    throw new Error(`${date} has no composed page`);
  const frag = await db.query.fragments.findFirst({
    where: and(eq(fragments.id, fragmentId), eq(fragments.editionDate, date)),
  });
  if (!frag) throw new Error(`fragment ${fragmentId} is not in ${date}`);
  const comp = await db.query.compositions.findFirst({
    where: and(
      eq(compositions.editionDate, date),
      eq(compositions.revision, ed.revision),
      eq(compositions.chosen, true),
    ),
  });
  const run = await db.query.bindingRuns.findFirst({
    where: and(
      eq(bindingRuns.editionDate, date),
      eq(bindingRuns.step, "publish"),
      eq(bindingRuns.status, "ok"),
    ),
    orderBy: desc(bindingRuns.id),
  });
  if (!comp) throw new Error(`no composition for ${date} r${ed.revision}`);
  await db.update(fragments).set({ moderation: "reject" }).where(eq(fragments.id, fragmentId));
  const { rows, ds } = await editionDataset(db, date, deps.skill.editor);
  const prev = ((run?.output as { headline?: Headline } | null)?.headline ?? null)?.filter(
    (h) => fragmentOf(h.src) !== fragmentId,
  );
  const headline = prev?.length ? prev : null;
  const doc = scrubText(comp.doc as Doc, frag.text, ds.editor.rareNote);
  const rev = ed.revision + 1;
  const dir = resolve(deps.workDir, date, `r${rev}`);
  const res = await rerenderEdition({
    date,
    dataset: { ...ds, headline: headline ?? [] },
    doc: doc as never,
    headline,
    stage: await deps.stage(),
    out: dir,
  });
  const key = `editions/${date}/r${rev}`;
  const placed = await storeRevision(deps, dir, key, rows);
  await db.transaction(async (tx) => {
    if (placed.length)
      await tx.insert(placements).values(placed.map((p) => ({ ...p, editionDate: date, revision: rev })));
    await tx.insert(compositions).values({
      editionDate: date,
      revision: rev,
      doc,
      lint: { ok: res.ok },
      fingerprint: comp.fingerprint,
      chosen: true,
    });
    await tx
      .update(editions)
      .set({ revision: rev, specPath: `${key}/spec.json` })
      .where(eq(editions.date, date));
    await tx.insert(bindingRuns).values({
      editionDate: date,
      step: "publish",
      status: "ok",
      output: { revision: rev, retracted: fragmentId, headline },
    });
    await tx
      .insert(opsActions)
      .values({ kind: "retract", target: { date, fragmentId, from: ed.revision, to: rev }, note });
  });
  return { revision: rev, ok: res.ok };
}
