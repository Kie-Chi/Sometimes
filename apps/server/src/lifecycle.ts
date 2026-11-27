import { addDays, type EditionDate, editionNo, lifecycle, localDate } from "@sometimes/almanac";
import { and, eq, inArray, ne } from "drizzle-orm";
import type { Clock } from "./clock";
import type { Db } from "./db";
import { editions } from "./db/schema";
import { type Jobs, QUEUES as LIFECYCLE_QUEUES } from "./jobs";
import { bankQuestion } from "./questions";

export type EditionRow = typeof editions.$inferSelect;

/** Create the edition row with its sun times if missing (FR-LC-1). */
export async function ensureEdition(db: Db, date: EditionDate): Promise<EditionRow> {
  const l = lifecycle(date);
  const no = editionNo(date);
  await db
    .insert(editions)
    .values({
      date,
      no,
      sunriseAt: l.opensAt,
      sunsetAt: l.sealsAt,
      hardDeadlineAt: l.hardDeadline,
      seed: `sometimes:${date}`,
      questionText: bankQuestion(no),
    })
    .onConflictDoNothing();
  return (await db.query.editions.findFirst({ where: eq(editions.date, date) }))!;
}

/**
 * Daily plan at 00:05 (FR-LC-1): create today's and tomorrow's editions and register one-off ticks at
 * sunrise, sunset and the hard deadline.
 */
export async function planDay(db: Db, clock: Clock, jobs: Jobs) {
  const today = localDate(clock.now());
  const ed = await ensureEdition(db, today);
  await ensureEdition(db, addDays(today, 1));
  for (const at of [ed.sunriseAt, ed.sunsetAt, ed.hardDeadlineAt])
    await jobs.send(LIFECYCLE_QUEUES.tick, {}, { startAfter: at, singletonKey: `tick:${at.toISOString()}` });
  return ed;
}

/**
 * Reconcile edition states with the clock: pending → live at sunrise, live → binding at sunset (queues
 * the bind job), and a closed page at the hard deadline if binding never finished (FR-LC-2). Safe to
 * run any number of times; the worker also runs it every minute.
 */
export async function tick(db: Db, clock: Clock, jobs: Jobs) {
  const now = clock.now();
  const today = localDate(now);
  for (const d of [today, addDays(today, 1)]) await ensureEdition(db, d);
  const open = await db.query.editions.findMany({
    where: and(
      ne(editions.state, "published"),
      inArray(editions.date, [addDays(today, -2), addDays(today, -1), today]),
    ),
  });
  const changes: { date: string; to: string }[] = [];
  for (const ed of open) {
    if (now >= ed.hardDeadlineAt) {
      await jobs.send(LIFECYCLE_QUEUES.closed, { date: ed.date }, { singletonKey: `closed:${ed.date}` });
      changes.push({ date: ed.date, to: "closed" });
      continue;
    }
    const want = now < ed.sunriseAt ? "pending" : now < ed.sunsetAt ? "live" : "binding";
    if (want === ed.state) continue;
    await db
      .update(editions)
      .set({ state: want })
      .where(and(eq(editions.date, ed.date), eq(editions.state, ed.state)));
    changes.push({ date: ed.date, to: want });
    if (want === "binding")
      await jobs.send(LIFECYCLE_QUEUES.bind, { date: ed.date }, { singletonKey: `bind:${ed.date}` });
  }
  return changes;
}
