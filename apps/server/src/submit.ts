import { sunTimes } from "@sometimes/almanac";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import type { Context, Hono } from "hono";
import { nanoid } from "nanoid";
import { RateLimiterDrizzle, RateLimiterRes } from "rate-limiter-flexible";
import type { Deps } from "./app";
import { editions, fragments, placements, rateLimits, reports, sites } from "./db/schema";
import { ApiError } from "./errors";
import { normalize, QUOTA, report, submission, targetEdition } from "./intake";
import { QUEUES } from "./jobs";

export interface Limits {
  /** Requests per minute per device, IP and site. */
  device: number;
  ip: number;
  site: number;
}
export const DEFAULT_LIMITS: Limits = { device: 20, ip: 60, site: 3000 };

const DEVICE = /^[A-Za-z0-9_-]{8,64}$/;

function clientIp(c: Context) {
  return (
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    c.req.header("x-real-ip") ||
    (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket
      ?.remoteAddress ||
    "unknown"
  );
}

/** Write routes: submit, delete, receipts (03 §4.2–4.3). */
export function submitRoutes(app: Hono, deps: Deps) {
  const { db, clock, jobs, moderation } = deps;
  const limits = deps.limits ?? DEFAULT_LIMITS;
  const limiter = (keyPrefix: string, points: number) =>
    new RateLimiterDrizzle({
      storeClient: db,
      schema: rateLimits,
      keyPrefix,
      points,
      duration: 60,
      clearExpiredByTimeout: false,
    });
  const byDevice = limiter("dev", limits.device);
  const byIp = limiter("ip", limits.ip);
  const bySite = limiter("site", limits.site);

  /** Site key + Origin allow-list (FR-EM-3) and device id (FR-SB-1). */
  async function writer(c: Context) {
    const key = c.req.header("x-site-key");
    const origin = c.req.header("origin");
    const site = key ? await db.query.sites.findFirst({ where: eq(sites.keyPublic, key) }) : undefined;
    if (site?.status !== "active" || !origin || !site.allowedOrigins.includes(origin))
      throw new ApiError("SITE_FORBIDDEN", "site key invalid or origin not allowed");
    const device = c.req.header("x-device-id") ?? "";
    if (!DEVICE.test(device)) throw new ApiError("INVALID_INPUT", "missing or malformed X-Device-Id");
    return { site, device };
  }

  async function limit(site: string, device: string, ip: string) {
    try {
      await Promise.all([byDevice.consume(device), byIp.consume(ip), bySite.consume(site)]);
    } catch (e) {
      if (!(e instanceof RateLimiterRes)) throw e;
      throw new ApiError("RATE_LIMITED", "too many requests", {
        "Retry-After": String(Math.ceil(e.msBeforeNext / 1000)),
      });
    }
  }

  app.post("/fragments", async (c) => {
    const { site, device } = await writer(c);
    await limit(site.id, device, clientIp(c));
    const parsed = submission.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      throw new ApiError("INVALID_INPUT", parsed.error.issues.map((i) => i.message).join("; "));
    const n = normalize(parsed.data);
    if (!n.ok) throw new ApiError("INVALID_INPUT", n.problems.join("; "));
    const v = n.value;
    if (v.type !== "handwriting" && moderation.blocked(v.text)) throw new ApiError("REJECTED");
    const now = clock.now();
    const edition = targetEdition(now, parsed.data.for === "next");
    const mine = and(
      eq(fragments.editionDate, edition),
      eq(fragments.deviceId, device),
      isNull(fragments.deletedAt),
    );
    if (v.type === "word") {
      const same = await db.query.fragments.findFirst({
        where: and(mine, eq(fragments.type, "word"), eq(fragments.text, v.text)),
      });
      if (same) return c.json({ receiptId: same.id, edition, status: "pending_review" }, 202);
    }
    const [used] = await db
      .select({ n: count() })
      .from(fragments)
      .where(and(mine, eq(fragments.type, v.type)));
    if ((used?.n ?? 0) >= QUOTA[v.type])
      throw new ApiError("QUOTA_EXCEEDED", `at most ${QUOTA[v.type]} per edition`);
    const id = nanoid(16);
    await db.insert(fragments).values({
      id,
      editionDate: edition,
      type: v.type,
      text: v.type === "handwriting" ? "" : v.text,
      cells: v.type === "handwriting" ? v.cells.map((x) => ({ ...x, ocrChar: null, confidence: 0 })) : null,
      deviceId: device,
      siteId: site.id,
      receivedAt: now,
    });
    await jobs.send(QUEUES.moderate, { id });
    return c.json({ receiptId: id, edition, status: "pending_review" }, 202);
  });

  app.delete("/fragments/:id", async (c) => {
    const { device } = await writer(c);
    const f = await db.query.fragments.findFirst({
      where: and(
        eq(fragments.id, c.req.param("id")),
        eq(fragments.deviceId, device),
        isNull(fragments.deletedAt),
      ),
    });
    if (!f) throw new ApiError("NOT_FOUND");
    const ed = await db.query.editions.findFirst({ where: eq(editions.date, f.editionDate) });
    const now = clock.now();
    if ((ed && (ed.state === "binding" || ed.state === "published")) || now >= sunTimes(f.editionDate).set)
      throw new ApiError("SEALED", "the edition is already sealed");
    await db.update(fragments).set({ deletedAt: now }).where(eq(fragments.id, f.id));
    return c.body(null, 204);
  });

  // FR-OP-3: reports go to the pending list; the same site and rate gates as submissions apply.
  app.post("/reports", async (c) => {
    const { site, device } = await writer(c);
    await limit(site.id, device, clientIp(c));
    const r = report.safeParse(await c.req.json().catch(() => null));
    if (!r.success) throw new ApiError("INVALID_INPUT", r.error.issues.map((i) => i.message).join("; "));
    const id = nanoid(16);
    await db.insert(reports).values({
      id,
      editionDate: r.data.edition,
      layer: r.data.layer ?? null,
      fragmentId: r.data.fragmentId ?? null,
      reason: r.data.reason,
      deviceId: device,
    });
    return c.json({ reportId: id }, 202);
  });

  app.get("/receipts", async (c) => {
    const ids = (c.req.query("ids") ?? "").split(",").filter(Boolean).slice(0, 50);
    if (!ids.length) return c.json([]);
    const rows = await db
      .select({ f: fragments, ed: editions })
      .from(fragments)
      .leftJoin(editions, eq(editions.date, fragments.editionDate))
      .where(and(inArray(fragments.id, ids), isNull(fragments.deletedAt)));
    const out = [];
    for (const { f, ed } of rows) {
      const base = { id: f.id, edition: f.editionDate };
      if (f.moderation === "pending") out.push({ ...base, status: "pending_review" });
      else if (f.moderation === "reject") out.push({ ...base, status: "rejected" });
      else {
        const p =
          ed?.state === "published"
            ? await db.query.placements.findFirst({
                where: and(
                  eq(placements.editionDate, f.editionDate),
                  eq(placements.revision, ed.revision),
                  eq(placements.fragmentId, f.id),
                ),
              })
            : undefined;
        out.push(
          p
            ? { ...base, status: "on_page", placement: { layer: p.layerId, bbox: p.bbox } }
            : { ...base, status: "accepted" },
        );
      }
    }
    return c.json(out);
  });
}
