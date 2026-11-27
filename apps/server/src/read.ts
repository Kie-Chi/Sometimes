import { addDays, type EditionDate, editionFor, lifecycle, localDate, toLocalIso } from "@sometimes/almanac";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Hono } from "hono";
import type { Deps } from "./app";
import { editions, fragments, placements, sites } from "./db/schema";
import { ApiError } from "./errors";
import { ensureEdition } from "./lifecycle";
import { wordCounts } from "./tally";

const LIVE_TTL_MS = 30_000;

/** Next instant the client should refresh at (FR-LC-3), from the edition's state. */
function nextTransition(date: EditionDate, state: string, now: Date): Date {
  const l = lifecycle(date);
  if (state === "pending") return l.opensAt;
  if (state === "live") return l.sealsAt;
  if (state === "binding") return now < l.bindTarget ? l.bindTarget : new Date(now.getTime() + 5 * 60_000);
  return lifecycle(addDays(date, 1)).opensAt;
}

/** Read routes (03 §4.1): /today and /live. */
export function readRoutes(app: Hono, deps: Deps) {
  const { db, clock, storage } = deps;
  const live = new Map<string, { at: number; body: unknown }>();

  app.get("/spaces/public/today", async (c) => {
    const now = clock.now();
    const date = localDate(now);
    const ed = await ensureEdition(db, date);
    const l = lifecycle(date);
    const first = await db.query.editions.findFirst({
      where: eq(editions.state, "published"),
      orderBy: editions.date,
    });
    const latest = await db.query.editions.findFirst({
      where: eq(editions.state, "published"),
      orderBy: desc(editions.date),
    });
    c.header("Cache-Control", "public, max-age=30, stale-while-revalidate=30");
    return c.json({
      date,
      first: first?.date ?? null,
      state: ed.state,
      sun: { rise: toLocalIso(l.opensAt), set: toLocalIso(l.sealsAt) },
      nextTransitionAt: toLocalIso(nextTransition(date, ed.state, now)),
      latestPublished: latest?.specPath ? { date: latest.date, spec: storage.url(latest.specPath) } : null,
      acceptingFor: editionFor(now),
    });
  });

  app.get("/spaces/public/live", async (c) => {
    const now = clock.now();
    // Today's live page, or tomorrow's while it already accepts submissions (BR-3a).
    const q = c.req.query("date");
    const date = q && q > editionFor(now) && q <= addDays(localDate(now), 1) ? q : editionFor(now);
    c.header("Cache-Control", "public, max-age=30");
    const hit = live.get(date);
    if (hit && now.getTime() - hit.at < LIVE_TTL_MS) return c.json(hit.body);
    const ed = await ensureEdition(db, date);
    const rows = await db
      .select({
        type: fragments.type,
        text: fragments.text,
        siteId: fragments.siteId,
        cells: fragments.cells,
      })
      .from(fragments)
      .where(
        and(eq(fragments.editionDate, date), eq(fragments.moderation, "pass"), isNull(fragments.deletedAt)),
      )
      .orderBy(desc(fragments.receivedAt));
    const recentGlyphs = rows
      .filter((r) => r.type === "handwriting")
      .flatMap((r) => (r.cells ?? []).map((x) => ({ char: x.ocrChar, strokes: x.strokes })))
      .slice(0, 6);
    const body = {
      date,
      question: ed.questionText,
      closesAt: toLocalIso(ed.sunsetAt),
      counts: { fragments: rows.length, sites: new Set(rows.map((r) => r.siteId)).size },
      hotWords: wordCounts(rows).slice(0, 12),
      recentGlyphs,
    };
    live.set(date, { at: now.getTime(), body });
    return c.json(body);
  });

  // FR-RC-2: when and where a fragment on a published page came from; site names only with consent.
  app.get("/fragments/:id/source", async (c) => {
    const [row] = await db
      .select({ at: fragments.receivedAt, name: sites.name, showName: sites.showName })
      .from(fragments)
      .innerJoin(placements, eq(placements.fragmentId, fragments.id))
      .innerJoin(
        editions,
        and(eq(editions.date, placements.editionDate), eq(editions.revision, placements.revision)),
      )
      .leftJoin(sites, eq(sites.id, fragments.siteId))
      .where(
        and(
          eq(fragments.id, c.req.param("id")),
          eq(editions.state, "published"),
          isNull(fragments.deletedAt),
        ),
      )
      .limit(1);
    if (!row) throw new ApiError("NOT_FOUND");
    c.header("Cache-Control", "public, max-age=3600");
    return c.json({ at: toLocalIso(row.at), site: row.showName ? row.name : null });
  });
}
