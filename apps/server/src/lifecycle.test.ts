import { lifecycle } from "@sometimes/almanac";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { editions } from "./db/schema";
import { ensureEdition, planDay, tick } from "./lifecycle";
import { moderateFragment } from "./moderate-job";
import { wordCounts } from "./tally";
import { testApp } from "./test-app";

type T = Awaited<ReturnType<typeof testApp>>;
let t: T | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

const D = "2026-11-27";
const L = lifecycle(D);
const state = async (date = D) =>
  (await t!.db.query.editions.findFirst({ where: eq(editions.date, date) }))?.state;

describe("scheduler and state machine", () => {
  it("plans the day at 00:05 with ticks at sunrise, sunset and the hard deadline", async () => {
    t = await testApp({ now: "2026-11-26T16:05:00Z" }); // 00:05 Beijing
    await planDay(t.db, t.clock, t.jobs);
    expect(t.jobs.sent.map((j) => j.options?.startAfter?.toISOString())).toEqual(
      [L.opensAt, L.sealsAt, L.hardDeadline].map((d) => d.toISOString()),
    );
    expect(await state()).toBe("pending");
    expect(await state("2026-11-28")).toBe("pending");
  });

  it("opens at sunrise, seals at sunset (queues binding) and closes at the hard deadline", async () => {
    t = await testApp({ now: "2026-11-26T16:05:00Z" });
    await tick(t.db, t.clock, t.jobs);
    expect(await state()).toBe("pending");
    t.clock.set(new Date(L.opensAt.getTime() + 1000));
    expect(await tick(t.db, t.clock, t.jobs)).toContainEqual({ date: D, to: "live" });
    expect(await state()).toBe("live");
    t.clock.set(new Date(L.sealsAt.getTime() + 1000));
    await tick(t.db, t.clock, t.jobs);
    expect(await state()).toBe("binding");
    expect(t.jobs.sent.filter((j) => j.name === "bind")).toEqual([
      { name: "bind", data: { date: D }, options: { singletonKey: `bind:${D}` } },
    ]);
    await tick(t.db, t.clock, t.jobs); // idempotent
    expect(t.jobs.sent.filter((j) => j.name === "bind")).toHaveLength(1);
    t.clock.set(new Date(L.hardDeadline.getTime() + 1000));
    await tick(t.db, t.clock, t.jobs);
    expect(t.jobs.sent.filter((j) => j.name === "closed").map((j) => j.data)).toContainEqual({ date: D });
  });
});

describe("GET /today and /live", () => {
  it("reports state, sun times, next transition and the accepting edition (03 §4.1)", async () => {
    t = await testApp({ now: "2026-11-27T02:00:00Z" }); // 10:00 Beijing
    await tick(t.db, t.clock, t.jobs);
    const r = await t.app.request("/v1/spaces/public/today");
    expect(r.headers.get("cache-control")).toContain("max-age=30");
    expect(await r.json()).toEqual({
      date: D,
      first: null,
      state: "live",
      sun: { rise: "2026-11-27T07:12:00+08:00", set: "2026-11-27T16:51:00+08:00" },
      nextTransitionAt: "2026-11-27T16:51:00+08:00",
      latestPublished: null,
      acceptingFor: D,
    });
    t.clock.set("2026-11-27T09:00:00Z"); // 17:00, after sunset
    await tick(t.db, t.clock, t.jobs);
    const after = await (await t.app.request("/v1/spaces/public/today")).json();
    expect(after).toMatchObject({ state: "binding", acceptingFor: "2026-11-28" });
    await t.db
      .update(editions)
      .set({ state: "published", specPath: "editions/2026-11-27/r1/spec.json" })
      .where(eq(editions.date, D));
    const pub = await (await t.app.request("/v1/spaces/public/today")).json();
    expect(pub.latestPublished).toEqual({ date: D, spec: "/cdn/editions/2026-11-27/r1/spec.json" });
    expect(pub.first).toBe(D);
    expect(pub.nextTransitionAt).toBe("2026-11-28T07:13:00+08:00");
  });

  it("serves the live snapshot with hot words, recent glyphs and a 30 s cache", async () => {
    t = await testApp({
      now: "2026-11-27T02:00:00Z",
      moderation: { ocr: async () => ({ char: "困", confidence: 0.9 }) },
    });
    const cell = { v: 1, w: 256, h: 256, durationMs: 500, strokes: [[40, 40, 0, 128, 30, 30, 20, 0]] };
    const ids: string[] = [];
    for (const [body, dev] of [
      [{ type: "word", text: "困" }, "device-0001"],
      [{ type: "word", text: "困" }, "device-0002"],
      [{ type: "word", text: "降温" }, "device-0001"],
      [{ type: "sentence", text: "下班路上看见月亮。" }, "device-0001"],
      [{ type: "handwriting", cells: [cell] }, "device-0003"],
    ] as const)
      ids.push((await (await t.post(body, dev)).json()).receiptId);
    for (const id of ids.slice(0, 4)) await moderateFragment(t.db, t.deps.moderation, id);
    const first = await (await t.app.request("/v1/spaces/public/live")).json();
    expect(first).toMatchObject({
      date: D,
      closesAt: "2026-11-27T16:51:00+08:00",
      counts: { fragments: 4, sites: 1 },
      hotWords: [
        { text: "困", count: 2 },
        { text: "降温", count: 1 },
      ],
      recentGlyphs: [],
    });
    expect(first.question).toBe((await ensureEdition(t.db, D)).questionText);
    await moderateFragment(t.db, t.deps.moderation, ids[4]!);
    expect((await (await t.app.request("/v1/spaces/public/live")).json()).counts.fragments).toBe(4); // cached
    t.clock.advance(31_000);
    const fresh = await (await t.app.request("/v1/spaces/public/live")).json();
    expect(fresh.hotWords[0]).toEqual({ text: "困", count: 3 });
    expect(fresh.recentGlyphs).toEqual([{ char: "困", strokes: cell.strokes }]);
  });

  it("caps one site at 40% of a word once there are 3 sites (BR-7)", () => {
    const rows = [
      ...Array.from({ length: 10 }, () => ({ type: "word" as const, text: "困", siteId: "a" })),
      { type: "word" as const, text: "困", siteId: "b" },
      { type: "word" as const, text: "困", siteId: "c" },
      { type: "word" as const, text: "冷", siteId: "c" },
    ];
    const [kun] = wordCounts(rows);
    expect(kun).toEqual({ text: "困", count: 3 });
    expect(wordCounts(rows.slice(0, 11))[0]).toEqual({ text: "困", count: 11 });
  });
});
