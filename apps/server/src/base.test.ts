import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getTableName, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { ManualClock } from "./clock";
import { schema } from "./db";
import { MemoryJobs } from "./jobs";
import { createLogger } from "./log";
import { defaultModeration } from "./moderation";
import { LocalStorage } from "./storage";
import { testDb } from "./test-db";

let t: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => {
  t = await testDb();
});
afterAll(() => t.close());

describe("foundation", () => {
  it("migrates every table of 02 §4", async () => {
    const rows = await t.db.execute<{ table_name: string }>(
      sql`select table_name from information_schema.tables where table_schema = 'public'`,
    );
    const names = rows.map((r) => r.table_name);
    for (const table of [
      schema.editions,
      schema.sites,
      schema.fragments,
      schema.placements,
      schema.compositions,
      schema.bindingRuns,
      schema.reports,
      schema.opsActions,
      schema.rateLimits,
    ])
      expect(names).toContain(getTableName(table));
  });

  it("enforces BR-8 at the database level", async () => {
    const row = {
      editionDate: "2026-11-27",
      type: "word" as const,
      text: "困",
      deviceId: "d1",
      siteId: "s1",
      receivedAt: new Date(),
    };
    await t.db.insert(schema.fragments).values({ ...row, id: "a" });
    await expect(t.db.insert(schema.fragments).values({ ...row, id: "b" })).rejects.toThrow();
    await t.db.insert(schema.fragments).values({ ...row, id: "c", type: "sentence" });
  });

  it("manual clock and local storage", async () => {
    const clock = new ManualClock("2026-11-27T00:00:00Z");
    clock.advance(60_000);
    expect(clock.now().toISOString()).toBe("2026-11-27T00:01:00.000Z");
    const s = new LocalStorage(await mkdtemp(join(tmpdir(), "st-")));
    await s.put("editions/a/spec.json", "{}");
    expect(new TextDecoder().decode((await s.get("editions/a/spec.json"))!)).toBe("{}");
    expect(await s.get("missing")).toBeNull();
    expect(() => s.path("../x")).toThrow();
    expect(s.url("a/b.png")).toBe("/cdn/a/b.png");
    const app = createApp({
      db: t.db,
      clock,
      storage: s,
      log: createLogger("silent"),
      jobs: new MemoryJobs(),
      moderation: defaultModeration(),
    });
    expect(await (await app.request("/health")).json()).toMatchObject({ ok: true });
  });
});
