import { and, desc, eq, like } from "drizzle-orm";
import type { Hono } from "hono";
import type { Deps } from "./app";
import { editions } from "./db/schema";
import { ApiError } from "./errors";

const TYPES: Record<string, string> = {
  json: "application/json; charset=utf-8",
  png: "image/png",
  webp: "image/webp",
  jpg: "image/jpeg",
  js: "text/javascript; charset=utf-8",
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

  api.get("/spaces/public/today.png", async (c) => {
    if ((c.req.query("size") ?? "story") !== "story")
      throw new ApiError("INVALID_INPUT", "only size=story is available");
    const rows = await db.query.editions.findMany({
      where: eq(editions.state, "published"),
      orderBy: desc(editions.date),
      limit: 10,
    });
    const e = rows.find((r) => r.compositionSource !== "closed" && r.specPath);
    if (!e) throw new ApiError("NOT_FOUND", "nothing published yet");
    c.header("Cache-Control", "public, max-age=300");
    return c.redirect(storage.url(storyOf(e.specPath!)), 302);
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
