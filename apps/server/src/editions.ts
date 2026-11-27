import { localDate } from "@sometimes/almanac";
import { and, desc, eq, like } from "drizzle-orm";
import type { Context, Hono } from "hono";
import type { Deps } from "./app";
import { editions } from "./db/schema";
import { ApiError } from "./errors";

const TYPES: Record<string, string> = {
  json: "application/json; charset=utf-8",
  png: "image/png",
  webp: "image/webp",
  jpg: "image/jpeg",
  js: "text/javascript; charset=utf-8",
  woff2: "font/woff2",
};

const storyOf = (specPath: string) => specPath.replace(/spec\.json$/, "story.png");
const flipOf = (specPath: string) => specPath.replace(/spec\.json$/, "flip.jpg");

/** Archive and image routes (03 §4.1) plus the local CDN for stored artifacts. */
export function editionRoutes(api: Hono, app: Hono, deps: Deps) {
  const { db, storage } = deps;

  api.get("/spaces/public/editions", async (c) => {
    const month = c.req.query("month") ?? "";
    if (!/^\d{4}-\d{2}$/.test(month)) throw new ApiError("INVALID_INPUT", "month must be YYYY-MM");
    const rows = await db.query.editions.findMany({
      where: and(eq(editions.state, "published"), like(editions.date, `${month}-%`)),
      orderBy: desc(editions.date),
    });
    c.header("Cache-Control", "public, max-age=60");
    return c.json(
      rows.map((e) => ({
        date: e.date,
        no: e.no,
        source: e.compositionSource,
        revision: e.revision,
        spec: storage.url(e.specPath!),
        thumb: e.compositionSource === "closed" ? null : storage.url(storyOf(e.specPath!)),
        flip: e.compositionSource === "closed" ? null : storage.url(flipOf(e.specPath!)),
      })),
    );
  });

  api.get("/spaces/public/editions/:date", async (c) => {
    const e = await db.query.editions.findFirst({ where: eq(editions.date, c.req.param("date")) });
    if (e?.state !== "published" || !e.specPath) throw new ApiError("NOT_FOUND", "not published");
    return c.redirect(storage.url(e.specPath), 302);
  });

  /** Image key of one day: its story page, or today's live leaf before binding finishes. */
  const imageOf = async (date: string) => {
    const e = await db.query.editions.findFirst({ where: eq(editions.date, date) });
    if (e?.state === "published") return e.compositionSource !== "closed" ? storyOf(e.specPath!) : null;
    if (date === localDate(deps.clock.now()) && (e?.state === "live" || e?.state === "binding"))
      return e.livePng;
    return null;
  };

  const today = async (c: Context) => {
    if ((c.req.query("size") ?? "story") !== "story")
      throw new ApiError("INVALID_INPUT", "only size=story is available");
    let key = await imageOf(localDate(deps.clock.now()));
    if (!key) {
      // Before sunrise, on a closed day or before the first live shot: the latest composed page.
      const rows = await db.query.editions.findMany({
        where: eq(editions.state, "published"),
        orderBy: desc(editions.date),
        limit: 10,
      });
      const e = rows.find((r) => r.compositionSource !== "closed" && r.specPath);
      if (!e) throw new ApiError("NOT_FOUND", "nothing published yet");
      key = storyOf(e.specPath!);
    }
    c.header("Cache-Control", "public, max-age=300");
    return c.redirect(storage.url(key), 302);
  };
  api.get("/spaces/public/today.png", today);
  // Short image links at the root: /today.png and /<date>.png.
  app.get("/today.png", today);
  app.get("/:file{[0-9]{4}-[0-9]{2}-[0-9]{2}\\.png}", async (c) => {
    const date = c.req.param("file").slice(0, 10);
    const key = await imageOf(date);
    if (!key) throw new ApiError("NOT_FOUND", "no image for this day");
    const past = date < localDate(deps.clock.now());
    c.header("Cache-Control", `public, max-age=${past ? 86400 : 300}`);
    return c.redirect(storage.url(key), 302);
  });

  // Local stand-in for the CDN: stored artifacts are immutable (02 §7).
  app.get("/cdn/*", async (c) => {
    const key = c.req.path.replace(/^\/cdn\//, "");
    let body: Uint8Array | null = null;
    try {
      body = await storage.get(decodeURIComponent(key));
    } catch {}
    if (!body) throw new ApiError("NOT_FOUND");
    return c.body(body as Uint8Array<ArrayBuffer>, 200, {
      "Content-Type": TYPES[key.split(".").pop() ?? ""] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Access-Control-Allow-Origin": "*",
    });
  });
}
