import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { lifecycle } from "@sometimes/almanac";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { editions } from "./db/schema";
import { tick } from "./lifecycle";
import { leafShooter, shootLive } from "./live";
import { moderateFragment } from "./moderate-job";
import { SITE_KEY, testApp } from "./test-app";

const D = "2026-11-27";
const ELEMENTS = resolve(import.meta.dirname, "../../../packages/elements");
let t: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => {
  // Own output dir: site.e2e rebuilds dist/ concurrently.
  const out = mkdtempSync(join(tmpdir(), "elements-"));
  execFileSync("npx", ["vite", "build", "--logLevel", "error", "--outDir", out], {
    cwd: ELEMENTS,
    env: { ...process.env, NODE_ENV: "production" },
  });
  t = await testApp({ now: "2026-11-27T02:00:00Z", site: { key: SITE_KEY, js: join(out, "sometimes.js") } });
}, 120_000);
afterAll(async () => {
  await t?.close();
});

const size = (png: Uint8Array) => {
  const v = new DataView(png.buffer, png.byteOffset);
  return [v.getUint32(16), v.getUint32(20)];
};
const loc = async (path: string) => {
  const r = await t.app.request(path);
  return { status: r.status, at: r.headers.get("location"), cache: r.headers.get("cache-control") };
};

describe("live leaf image and short image links", () => {
  it("shoots the live leaf only when its fragments change", async () => {
    await tick(t.db, t.clock, t.jobs);
    expect((await loc("/today.png")).status).toBe(404);
    const id = (await (await t.post({ type: "word", text: "雪夜" })).json()).receiptId as string;
    await moderateFragment(t.db, t.deps.moderation, id);
    const deps = { db: t.db, storage: t.storage, clock: t.clock, shoot: leafShooter(t.app) };
    const first = await shootLive(deps);
    expect(first).toMatchObject({ date: D, fragments: 1 });
    const png = (await t.storage.get(first!.key))!;
    expect(size(png)).toEqual([900, 1500]);
    expect(await shootLive(deps)).toBeNull();

    t.clock.set(new Date(t.clock.now().getTime() + 600_000));
    const id2 = (await (await t.post({ type: "word", text: "热汤" }, "device-0002")).json()).receiptId;
    await moderateFragment(t.db, t.deps.moderation, id2);
    const second = await shootLive(deps);
    expect(second?.key).not.toBe(first!.key);

    for (const path of ["/today.png", `/${D}.png`, "/v1/spaces/public/today.png"])
      expect(await loc(path)).toEqual({
        status: 302,
        at: `/cdn/${second!.key}`,
        cache: "public, max-age=300",
      });
    expect((await loc("/2026-11-26.png")).status).toBe(404);
    expect((await loc("/2026-13-40.png")).status).toBe(404);
  }, 60_000);

  it("keeps the last live shot while binding, then points at the story page", async () => {
    t.clock.set(new Date(lifecycle(D).sealsAt.getTime() + 60_000));
    await tick(t.db, t.clock, t.jobs);
    expect(
      await shootLive({ db: t.db, storage: t.storage, clock: t.clock, shoot: leafShooter(t.app) }),
    ).toBeNull();
    expect((await loc("/today.png")).at).toMatch(new RegExp(`^/cdn/live/${D}/`));

    await t.db
      .update(editions)
      .set({ state: "published", specPath: `editions/${D}/r1/spec.json`, compositionSource: "agent" })
      .where(eq(editions.date, D));
    const story = `/cdn/editions/${D}/r1/story.png`;
    expect((await loc("/today.png")).at).toBe(story);
    t.clock.set(new Date("2026-11-28T02:00:00Z"));
    expect(await loc(`/${D}.png`)).toEqual({ status: 302, at: story, cache: "public, max-age=86400" });
    // Before today's first shot, /today.png falls back to the latest composed page.
    await tick(t.db, t.clock, t.jobs);
    expect((await loc("/today.png")).at).toBe(story);
    expect((await loc("/2026-11-28.png")).status).toBe(404);

    await t.db.update(editions).set({ compositionSource: "closed" }).where(eq(editions.date, D));
    expect((await loc(`/${D}.png`)).status).toBe(404);
  });
});
