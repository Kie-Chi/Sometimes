import { serve } from "@hono/node-server";
import { PgBoss } from "pg-boss";
import { createApp } from "./app";
import { systemClock } from "./clock";
import { loadConfig } from "./config";
import { migrateDb, openDb } from "./db";
import { bossJobs, QUEUES } from "./jobs";
import { createLogger } from "./log";
import { defaultModeration, readWordList } from "./moderation";
import { ensureHomeSite } from "./site";
import { LocalStorage } from "./storage";

/** API process: HTTP API and the site page. */
const config = loadConfig();
const log = createLogger(config.LOG_LEVEL);
const { db, client } = openDb(config.DATABASE_URL);
await migrateDb(db, client);
await ensureHomeSite(db, config.HOME_SITE_KEY, config.PUBLIC_ORIGIN);
const boss = new PgBoss(config.DATABASE_URL);
boss.on("error", (e) => log.error(e));
await boss.start();
for (const q of Object.values(QUEUES)) await boss.createQueue(q);
const app = createApp({
  db,
  clock: systemClock,
  storage: new LocalStorage(config.STORAGE_DIR, config.CDN_BASE),
  log,
  jobs: bossJobs(boss),
  moderation: defaultModeration(readWordList(config.MODERATION_WORDS_FILE)),
  site: { key: config.HOME_SITE_KEY, js: config.ELEMENTS_JS },
});
serve({ fetch: app.fetch, port: config.PORT }, (i) => log.info(`api listening on :${i.port}`));
