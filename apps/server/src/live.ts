import { localDate } from "@sometimes/almanac";
import { shootElement } from "@sometimes/binder";
import { and, count, eq, isNull } from "drizzle-orm";
import type { Hono } from "hono";
import type { Clock } from "./clock";
import type { Db } from "./db";
import { editions, fragments } from "./db/schema";
import type { Storage } from "./storage";

/** Renders the live leaf of `date` to a 900x1500 PNG. */
export type LeafShooter = (date: string) => Promise<Uint8Array>;

/**
 * Today's live leaf image for /today.png (03 §4.1): while the edition is live, re-shoot it when
 * the number of passing fragments changed. Each shot gets a new key so cached copies stay valid.
 */
export async function shootLive(deps: { db: Db; storage: Storage; clock: Clock; shoot: LeafShooter }) {
  const { db, storage, clock } = deps;
  const now = clock.now();
  const date = localDate(now);
  const ed = await db.query.editions.findFirst({ where: eq(editions.date, date) });
  if (ed?.state !== "live") return null;
  const [row] = await db
    .select({ n: count() })
    .from(fragments)
    .where(
      and(eq(fragments.editionDate, date), eq(fragments.moderation, "pass"), isNull(fragments.deletedAt)),
    );
  const n = row?.n ?? 0;
  if (ed.livePng && ed.liveCount === n) return null;
  const key = `live/${date}/${now.getTime()}.png`;
  await storage.put(key, await deps.shoot(date));
  await db.update(editions).set({ livePng: key, liveCount: n }).where(eq(editions.date, date));
  return { date, key, fragments: n };
}

/** Headless Chrome shot of the app's own leaf page; requests never leave the process. */
export function leafShooter(app: Hono): LeafShooter {
  return (date) =>
    shootElement({
      url: `http://leaf.local/_leaf/${date}`,
      handle: async (req) => app.fetch(req),
      selector: "sometimes-page .leafbox",
      ready: "document.querySelector('sometimes-page')?.shadowRoot?.querySelector('.lq')?.textContent.trim()",
      width: 900,
    });
}
