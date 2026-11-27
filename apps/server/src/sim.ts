import { addDays, lifecycle, localDate } from "@sometimes/almanac";
import type { BindSummary, Stage } from "@sometimes/binder";
import type { ChatModel } from "@sometimes/composer";
import { makeDataset } from "@sometimes/fixtures";
import type { Preset } from "@sometimes/presets";
import { and, eq } from "drizzle-orm";
import { editions, fragments, sites } from "./db/schema";
import { QUEUES } from "./jobs";
import { planDay, tick } from "./lifecycle";
import { moderateFragment } from "./moderate-job";
import { bindAndPublish, publishClosed } from "./publish";
import { testApp } from "./test-app";

export interface SimDay {
  date: string;
  submitted: number;
  accepted: number;
  sealsAt: string;
  publishedAt: string | null;
  source: string | null;
  rounds?: number;
  ok?: boolean;
  maxSimilarity?: number;
  bindMs?: number;
}

const SITES = ["https://a.example.com", "https://b.example.com", "https://c.example.com"];
const at = (j: { options?: { startAfter?: Date } }) => j.options?.startAfter?.getTime() ?? 0;

/**
 * Drive the server through consecutive days on a virtual clock (06 M3 acceptance): readers submit
 * through the HTTP API, moderation and lifecycle jobs run when due, and the bind job publishes at
 * sunset with the given editor model.
 */
export async function simulate(opts: {
  days: number;
  from: string;
  perDay: number;
  model: ChatModel;
  modelName: string;
  presets: Preset[];
  stage: Stage;
  workDir: string;
  log?: (msg: string) => void;
}): Promise<SimDay[]> {
  const log = opts.log ?? (() => {});
  const huge = { device: 1e6, ip: 1e6, site: 1e6 };
  const t = await testApp({ now: `${addDays(opts.from, -1)}T16:05:00Z`, limits: huge });
  const bound = new Map<string, BindSummary>();
  const deps = {
    db: t.db,
    storage: t.storage,
    model: opts.model,
    modelName: opts.modelName,
    presets: opts.presets,
    stage: async () => opts.stage,
    workDir: opts.workDir,
    clock: t.clock,
  };
  /** Run every job due by `until` in time order (what pg-boss does in production), then move the clock. */
  async function runUntil(until: Date) {
    for (;;) {
      const due = t.jobs.sent.filter((j) => at(j) <= until.getTime()).sort((a, b) => at(a) - at(b))[0];
      if (!due) break;
      t.jobs.sent.splice(t.jobs.sent.indexOf(due), 1);
      if (at(due) > t.clock.now().getTime()) t.clock.set(new Date(at(due)));
      const data = due.data as { id?: string; date?: string };
      if (due.name === QUEUES.moderate) await moderateFragment(t.db, t.deps.moderation, data.id!);
      else if (due.name === QUEUES.tick) await tick(t.db, t.clock, t.jobs);
      else if (due.name === QUEUES.closed) await publishClosed(t.db, t.storage, data.date!, t.clock);
      else if (due.name === QUEUES.bind) {
        log(`${data.date}: sealed, binding at ${t.clock.now().toISOString()}`);
        const s = await bindAndPublish(deps, data.date!);
        if (s) bound.set(data.date!, s);
      }
    }
    if (until > t.clock.now()) t.clock.set(until);
  }

  try {
    await t.db
      .insert(sites)
      .values(
        SITES.map((o, i) => ({
          id: `sim${i}`,
          keyPublic: `pk_sim${i}`,
          name: `站点${i}`,
          allowedOrigins: [o],
        })),
      );
    const out: SimDay[] = [];
    for (let d = 0; d < opts.days; d++) {
      const date = addDays(opts.from, d);
      await runUntil(new Date(`${addDays(date, -1)}T16:05:00Z`)); // 00:05 Beijing
      await planDay(t.db, t.clock, t.jobs);
      // Fragments dated after the previous sunset belong to this edition (BR-3).
      const prevSeal = lifecycle(addDays(date, -1)).sealsAt;
      const posts = makeDataset(opts.perDay, { date })
        .fragments.map((f) => ({ f, when: new Date(f.at) }))
        .filter(
          ({ when }) => when >= prevSeal && (localDate(when) === date || when < lifecycle(date).sealsAt),
        )
        .sort((a, b) => a.when.getTime() - b.when.getTime());
      let submitted = 0;
      for (const { f, when } of posts) {
        await runUntil(when);
        const body =
          f.type === "glyph"
            ? { type: "handwriting", cells: [{ v: 1, w: 256, h: 256, durationMs: 1200, strokes: f.strokes }] }
            : { type: f.type, text: f.text };
        const site = Number(f.site.replace(/\D/g, "")) % SITES.length;
        const r = await t.app.request("/v1/fragments", {
          method: "POST",
          headers: {
            ...t.headers(`${f.contributor}_${date.replaceAll("-", "")}`),
            Origin: SITES[site]!,
            "X-Site-Key": `pk_sim${site}`,
          },
          body: JSON.stringify(body),
        });
        if (r.status === 202) submitted++;
      }
      await runUntil(lifecycle(date).bindTarget);
      const ed = (await t.db.query.editions.findFirst({ where: eq(editions.date, date) }))!;
      const accepted = await t.db.$count(
        fragments,
        and(eq(fragments.editionDate, date), eq(fragments.moderation, "pass")),
      );
      const s = bound.get(date);
      out.push({
        date,
        submitted,
        accepted,
        sealsAt: ed.sunsetAt.toISOString(),
        publishedAt: ed.publishedAt?.toISOString() ?? null,
        source: ed.compositionSource,
        ...(s ? { rounds: s.rounds, ok: s.ok, maxSimilarity: s.maxSimilarity, bindMs: s.ms } : {}),
      });
      log(`${date}: ${ed.state} (${ed.compositionSource ?? "-"}) at ${ed.publishedAt?.toISOString() ?? "-"}`);
    }
    return out;
  } finally {
    await t.close();
  }
}
