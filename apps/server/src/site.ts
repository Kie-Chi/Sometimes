import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { sql } from "drizzle-orm";
import type { Context, Hono } from "hono";
import type { Db } from "./db";
import { sites } from "./db/schema";
import { ApiError } from "./errors";

export interface SiteOptions {
  /** Public key of the server's own site (submissions from the site page). */
  key: string;
  /** Built element bundle (packages/elements/dist/sometimes.js); the site's calendar.js sits next to it. */
  js: string;
}

/** Register the server's own site page as a contributing site (FR-EM-3 applies to it too). */
export async function ensureHomeSite(db: Db, key: string, origin: string) {
  await db
    .insert(sites)
    .values({ id: "home", keyPublic: key, name: "有时", allowedOrigins: [origin], showName: true })
    .onConflictDoUpdate({
      target: sites.id,
      set: {
        keyPublic: key,
        allowedOrigins: sql`array(select distinct unnest(${sites.allowedOrigins} || array[${origin}]::text[]))`,
      },
    });
}

const page = (key: string) => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>有时 · Sometimes</title>
<link rel="icon" href="data:," />
<style>
  html { background: #e8e3d9 }
  body { margin: 0; min-height: 100%; background: radial-gradient(ellipse 70% 50% at 50% 14%, #f3efe7, #e8e3d9 70%) no-repeat; color: #3b3631 }
  main { max-width: 560px; margin: 0 auto; padding: 28px 4px 48px }
  sometimes-calendar:not(:defined) { display: block; height: 640px }
</style>
<script type="module" src="/calendar.js"></script>
</head>
<body>
<main><sometimes-calendar api="/" site-key="${key}"></sometimes-calendar></main>
</body>
</html>
`;

/** Bare live leaf at 900px wide; the worker screenshots it for /today.png (not linked anywhere). */
const leafPage = (date: string) => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<style>body { margin: 0; width: 900px }</style>
<script type="module" src="/sometimes.js"></script></head>
<body><sometimes-page api="/" date="${date}"></sometimes-page></body></html>
`;

/** The server's own site page (02 §1): the calendar with submission, at the root path. */
export function siteRoutes(app: Hono, opts: SiteOptions) {
  app.get("/", (c) => {
    c.header("Cache-Control", "public, max-age=300");
    return c.html(page(opts.key));
  });
  app.get("/_leaf/:date{[0-9]{4}-[0-9]{2}-[0-9]{2}}", (c) => {
    c.header("Cache-Control", "no-store");
    return c.html(leafPage(c.req.param("date")));
  });
  const script = (file: string) => async (c: Context) => {
    const body = await readFile(file).catch(() => null);
    if (!body) throw new ApiError("NOT_FOUND", "element bundle not built");
    return c.body(body, 200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    });
  };
  app.get("/sometimes.js", script(opts.js));
  // The wall calendar is only for this site; embeds keep using sometimes.js.
  app.get("/calendar.js", script(join(dirname(opts.js), "calendar.js")));
}
