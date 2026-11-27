import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp, type Deps } from "./app";
import { ManualClock } from "./clock";
import { sites } from "./db/schema";
import { MemoryJobs } from "./jobs";
import { createLogger } from "./log";
import { defaultModeration, type Moderation } from "./moderation";
import type { SiteOptions } from "./site";
import { LocalStorage } from "./storage";
import type { Limits } from "./submit";
import { testDb } from "./test-db";

export const ORIGIN = "https://blog.example.com";
export const SITE_KEY = "pk_test";

/** App wired to a fresh database, a manual clock, memory jobs and a temp storage dir. */
export async function testApp(
  opts: { now?: string; limits?: Limits; moderation?: Partial<Moderation>; site?: SiteOptions } = {},
) {
  const t = await testDb();
  const clock = new ManualClock(opts.now ?? "2026-11-27T02:00:00Z");
  const jobs = new MemoryJobs();
  const storage = new LocalStorage(await mkdtemp(join(tmpdir(), "sometimes-")));
  const moderation = { ...defaultModeration(), ...opts.moderation };
  const deps: Deps = {
    db: t.db,
    clock,
    storage,
    log: createLogger("silent"),
    jobs,
    moderation,
    ...(opts.limits ? { limits: opts.limits } : {}),
    ...(opts.site ? { site: opts.site } : {}),
  };
  await t.db
    .insert(sites)
    .values({ id: "s1", keyPublic: SITE_KEY, name: "测试站", allowedOrigins: [ORIGIN] });
  const app = createApp(deps);
  const headers = (device = "device-0001", extra: Record<string, string> = {}) => ({
    "Content-Type": "application/json",
    Origin: ORIGIN,
    "X-Site-Key": SITE_KEY,
    "X-Device-Id": device,
    "X-Forwarded-For": "10.0.0.1",
    ...extra,
  });
  const post = (body: unknown, device?: string, extra?: Record<string, string>) =>
    app.request("/v1/fragments", {
      method: "POST",
      headers: headers(device, extra),
      body: JSON.stringify(body),
    });
  return { ...t, app, deps, clock, jobs, storage, headers, post };
}
