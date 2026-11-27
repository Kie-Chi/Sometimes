import { randomBytes } from "node:crypto";
import { and, desc, eq, ne } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { Db } from "./db";
import { editions, opsActions, reports, sites } from "./db/schema";
import type { Storage } from "./storage";

/** Issue a public site key bound to an Origin allow-list (FR-OP-1, FR-EM-3). */
export async function issueSite(db: Db, o: { name: string; origins: string[]; showName?: boolean }) {
  const id = `site_${nanoid(10)}`;
  const key = `pk_${randomBytes(12).toString("base64url")}`;
  await db
    .insert(sites)
    .values({ id, keyPublic: key, name: o.name, allowedOrigins: o.origins, showName: o.showName ?? false });
  await db.insert(opsActions).values({ kind: "site.issue", target: { id, origins: o.origins } });
  return { id, key };
}

/** Revoke a site key; its writes are refused from now on (403 SITE_FORBIDDEN). */
export async function revokeSite(db: Db, id: string, note = "") {
  const [row] = await db
    .update(sites)
    .set({ status: "revoked" })
    .where(eq(sites.id, id))
    .returning({ id: sites.id });
  if (!row) throw new Error(`no site ${id}`);
  await db.insert(opsActions).values({ kind: "site.revoke", target: { id }, note });
}

/**
 * Add flip.jpg next to story.png for published editions bound before it existed (FR-AR-2).
 * Only transcodes the stored image; no model, no re-render.
 */
export async function backfillFlips(
  db: Db,
  storage: Storage,
  convert: (pngs: Buffer[]) => Promise<Buffer[]>,
): Promise<string[]> {
  const rows = await db.query.editions.findMany({
    where: and(eq(editions.state, "published"), ne(editions.compositionSource, "closed")),
    orderBy: editions.date,
  });
  const todo: { date: string; key: string; png: Buffer }[] = [];
  for (const e of rows) {
    if (!e.specPath) continue;
    const key = e.specPath.replace(/spec\.json$/, "flip.jpg");
    if (await storage.get(key)) continue;
    const png = await storage.get(e.specPath.replace(/spec\.json$/, "story.png"));
    if (png) todo.push({ date: e.date, key, png: Buffer.from(png) });
  }
  if (!todo.length) return [];
  const jpgs = await convert(todo.map((t) => t.png));
  for (const [i, t] of todo.entries()) await storage.put(t.key, jpgs[i]!);
  const dates = todo.map((t) => t.date);
  await db.insert(opsActions).values({ kind: "flip.backfill", target: { dates } });
  return dates;
}

/** Pending reports, newest first (FR-OP-3). */
export function openReports(db: Db) {
  return db.query.reports.findMany({ where: eq(reports.status, "open"), orderBy: desc(reports.at) });
}

export async function closeReport(db: Db, id: string, note = "") {
  const [row] = await db
    .update(reports)
    .set({ status: "closed" })
    .where(eq(reports.id, id))
    .returning({ id: reports.id });
  if (!row) throw new Error(`no report ${id}`);
  await db.insert(opsActions).values({ kind: "report.close", target: { id }, note });
}
