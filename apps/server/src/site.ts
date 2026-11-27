import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import type { Hono } from "hono";
import type { Db } from "./db";
import { sites } from "./db/schema";
import { ApiError } from "./errors";

export interface SiteOptions {
  /** Public key of the server's own site (submissions from the site page). */
  key: string;
  /** Built element bundle (packages/elements/dist/sometimes.js). */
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
  body { margin: 0; background: #ece6d8; color: #1b1b1b; font-family: "Songti SC", "Noto Serif SC", serif }
  main { max-width: 520px; margin: 0 auto; padding: 24px 16px 48px }
  h1 { font-size: 18px; letter-spacing: .3em; font-weight: 600; margin: 0 0 16px; text-align: center }
  footer { font-size: 12px; color: #6b655c; text-align: center; margin-top: 24px }
</style>
<script type="module" src="/sometimes.js"></script>
</head>
<body>
<main>
  <h1>有时</h1>
  <sometimes-page api="/" site-key="${key}" nav="on" submit="on" size="standard"></sometimes-page>
  <footer>每天日出开张，日落封存。今天的页由今天的大家写成。</footer>
</main>
</body>
</html>
`;

/** The server's own site page (02 §1): the calendar with submission, at the root path. */
export function siteRoutes(app: Hono, opts: SiteOptions) {
  app.get("/", (c) => {
    c.header("Cache-Control", "public, max-age=300");
    return c.html(page(opts.key));
  });
  app.get("/sometimes.js", async (c) => {
    const body = await readFile(opts.js).catch(() => null);
    if (!body) throw new ApiError("NOT_FOUND", "element bundle not built");
    return c.body(body, 200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    });
  });
}
