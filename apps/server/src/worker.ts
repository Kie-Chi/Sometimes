import { openStage, type Stage } from "@sometimes/binder";
import { loadSkill } from "@sometimes/presets/node";
import { PgBoss } from "pg-boss";
import { createApp } from "./app";
import { systemClock } from "./clock";
import { loadConfig, loadDotEnv } from "./config";
import { migrateDb, openDb } from "./db";
import { bossJobs, QUEUES } from "./jobs";
import { planDay, tick } from "./lifecycle";
import { leafShooter, shootLive } from "./live";
import { createLogger } from "./log";
import { editorModel } from "./model";
import { moderateFragment } from "./moderate-job";
import { defaultModeration, readWordList } from "./moderation";
import { bindAndPublish, publishClosed } from "./publish";
import { LocalStorage } from "./storage";

/** Worker process: scheduler, moderation and binding jobs. */
loadDotEnv();
const config = loadConfig();
const log = createLogger(config.LOG_LEVEL);
const { db, client } = openDb(config.DATABASE_URL);
await migrateDb(db, client);
const moderation = defaultModeration(readWordList(config.MODERATION_WORDS_FILE));
const boss = new PgBoss(config.DATABASE_URL);
boss.on("error", (e) => log.error(e));
await boss.start();
for (const q of Object.values(QUEUES)) await boss.createQueue(q);

await boss.work<{ id: string }>(QUEUES.moderate, async (jobs) => {
  for (const j of jobs)
    log.info({ id: j.data.id, result: await moderateFragment(db, moderation, j.data.id) }, "moderated");
});
const jobs = bossJobs(boss);
const storage = new LocalStorage(config.STORAGE_DIR, config.CDN_BASE);
const skill = loadSkill(config.LAYOUT_SKILL_DIR);
const { model, name: modelName } = await editorModel(process.env, skill.presets);
let stage: Promise<Stage> | undefined;
const bindDeps = {
  db,
  storage,
  model,
  modelName,
  skill,
  workDir: config.WORK_DIR,
  stage: () => (stage ??= openStage()),
};
await boss.work<{ date: string }>(QUEUES.bind, async (list) => {
  for (const j of list)
    log.info({ date: j.data.date, summary: await bindAndPublish(bindDeps, j.data.date) }, "bound");
});
await boss.work<{ date: string }>(QUEUES.closed, async (list) => {
  for (const j of list)
    log.info({ date: j.data.date, closed: await publishClosed(db, storage, j.data.date) }, "closed");
});
await boss.work(QUEUES.planDay, async () => {
  await planDay(db, systemClock, jobs);
});
await boss.work(QUEUES.tick, async () => {
  const changes = await tick(db, systemClock, jobs);
  if (changes.length) log.info({ changes }, "editions changed");
});
// The live leaf for /today.png, rendered by an in-process copy of the api (no network).
const shoot = leafShooter(
  createApp({
    db,
    clock: systemClock,
    storage,
    log,
    jobs,
    moderation,
    site: { key: config.HOME_SITE_KEY, js: config.ELEMENTS_JS },
  }),
);
await boss.work(QUEUES.liveShot, async () => {
  const shot = await shootLive({ db, storage, clock: systemClock, shoot });
  if (shot) log.info(shot, "live leaf shot");
});
// FR-LC-1: plan at 00:05 Beijing; the per-minute tick is a safety net for missed one-off ticks.
await boss.schedule(QUEUES.planDay, "5 0 * * *", null, { tz: "Asia/Shanghai" });
await boss.schedule(QUEUES.tick, "* * * * *");
await boss.schedule(QUEUES.liveShot, "*/10 * * * *");
await planDay(db, systemClock, jobs);
log.info({ now: systemClock.now() }, "worker started");
