import { Hono } from "hono";
import { cors } from "hono/cors";
import type { Clock } from "./clock";
import type { Db } from "./db";
import { editionRoutes } from "./editions";
import { ApiError } from "./errors";
import type { Jobs } from "./jobs";
import type { Logger } from "./log";
import type { Moderation } from "./moderation";
import { readRoutes } from "./read";
import { type SiteOptions, siteRoutes } from "./site";
import type { Storage } from "./storage";
import { type Limits, submitRoutes } from "./submit";

export interface Deps {
  db: Db;
  clock: Clock;
  storage: Storage;
  log: Logger;
  jobs: Jobs;
  moderation: Moderation;
  limits?: Limits;
  site?: SiteOptions;
}

/** HTTP API v1 (03 §4), mounted at /v1. */
export function createApp(deps: Deps) {
  const api = new Hono();
  api.use(
    cors({
      origin: (o) => o,
      allowMethods: ["GET", "POST", "DELETE"],
      allowHeaders: ["Content-Type", "X-Site-Key", "X-Device-Id"],
      exposeHeaders: ["Retry-After"],
      maxAge: 86400,
    }),
  );
  readRoutes(api, deps);
  submitRoutes(api, deps);

  const app = new Hono();
  app.onError((e, c) => {
    if (e instanceof ApiError)
      return c.json({ error: { code: e.code, message: e.message } }, e.status, e.headers);
    deps.log.error(e);
    return c.json({ error: { code: "INTERNAL", message: "internal error" } }, 500);
  });
  app.notFound((c) => c.json({ error: { code: "NOT_FOUND", message: "not found" } }, 404));
  app.get("/health", (c) => c.json({ ok: true, now: deps.clock.now().toISOString() }));
  editionRoutes(api, app, deps);
  if (deps.site) siteRoutes(app, deps.site);
  app.route("/v1", api);
  return app;
}
