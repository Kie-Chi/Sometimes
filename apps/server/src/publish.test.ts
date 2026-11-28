import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lifecycle } from "@sometimes/almanac";
import { fakeEditor, flipImages, openStage, type Stage } from "@sometimes/binder";
import { loadSkill } from "@sometimes/presets/node";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "./config";
import { editions, fragments, opsActions, placements } from "./db/schema";
import { tick } from "./lifecycle";
import { moderateFragment } from "./moderate-job";
import { backfillFlips } from "./ops";
import { bindAndPublish, publishClosed, retract } from "./publish";
import { testApp } from "./test-app";
import { seedEdition } from "./test-seed";

const skill = loadSkill();

const D = "2026-11-27";
let t: Awaited<ReturnType<typeof testApp>>;
let stage: Stage;
beforeAll(async () => {
  t = await testApp({ now: "2026-11-27T02:00:00Z" });
  stage = await openStage();
}, 90_000);
afterAll(async () => {
  await stage?.close();
  await t?.close();
});

describe("binding and publishing", () => {
  it("binds with the fake editor, publishes r1 and records placements", async () => {
    await seedEdition(t.db, D);
    const mine = (await (await t.post({ type: "word", text: "雪夜" })).json()).receiptId as string;
    await moderateFragment(t.db, t.deps.moderation, mine);
    t.clock.set(new Date(lifecycle(D).sealsAt.getTime() + 60_000));
    await tick(t.db, t.clock, t.jobs);
    const summary = await bindAndPublish(
      {
        db: t.db,
        storage: t.storage,
        model: fakeEditor(skill.presets),
        skill,
        stage: async () => stage,
        workDir: await mkdtemp(join(tmpdir(), "bind-")),
      },
      D,
    );
    expect(summary?.source).toBeDefined();
    const ed = await t.db.query.editions.findFirst({ where: eq(editions.date, D) });
    expect(ed).toMatchObject({ state: "published", revision: 1, specPath: `editions/${D}/r1/spec.json` });
    const ps = await t.db.select().from(placements).where(eq(placements.editionDate, D));
    expect(ps.length).toBeGreaterThan(10);
    expect(ps.every((p) => p.bbox.length === 4 && p.bbox[2]! > 0)).toBe(true);
    const [receipt] = await (await t.app.request(`/v1/receipts?ids=${mine}`)).json();
    expect(receipt.status).toBe("on_page");
    expect(receipt.placement.bbox).toHaveLength(4);
    // The editor's question moves to the next edition.
    const next = await t.db.query.editions.findFirst({ where: eq(editions.date, "2026-11-28") });
    expect(next?.questionText).toBeTruthy();
    // Binding is idempotent once published.
    expect(
      await bindAndPublish(
        {
          db: t.db,
          storage: t.storage,
          model: fakeEditor([]),
          skill: { ...skill, presets: [] },
          stage: async () => stage,
          workDir: "/nonexistent",
        },
        D,
      ),
    ).toBeNull();
  }, 180_000);

  it("serves the archive, the 302s and the stored artifacts", async () => {
    const r = await t.app.request(`/v1/spaces/public/editions/${D}`);
    expect(r.status).toBe(302);
    const spec = await t.app.request(r.headers.get("location")!);
    expect(spec.headers.get("cache-control")).toContain("immutable");
    const body = await spec.json();
    expect(body).toHaveProperty("layers");
    // Its font subsets are stored beside it (relative paths) when the font files were fetched.
    for (const rel of Object.values<string>(body.fonts ?? {})) {
      const font = await t.app.request(new URL(rel, `http://x${r.headers.get("location")}`).pathname);
      expect(font.headers.get("content-type")).toBe("font/woff2");
    }
    const png = await t.app.request("/v1/spaces/public/today.png?size=story");
    expect(png.headers.get("location")).toBe(`/cdn/editions/${D}/r1/story.png`);
    const img = await t.app.request(png.headers.get("location")!);
    expect(img.headers.get("content-type")).toBe("image/png");
    expect((await img.arrayBuffer()).byteLength).toBeGreaterThan(10_000);
    const list = await (await t.app.request("/v1/spaces/public/editions?month=2026-11")).json();
    expect(list).toEqual([
      {
        date: D,
        no: 331,
        source: expect.any(String),
        revision: 1,
        spec: `/cdn/editions/${D}/r1/spec.json`,
        thumb: `/cdn/editions/${D}/r1/story.png`,
        flip: `/cdn/editions/${D}/r1/flip.jpg`,
      },
    ]);
    // FR-AR-2: the site calendar turns this lighter image while flipping.
    const flip = await t.app.request(list[0].flip);
    expect(flip.headers.get("content-type")).toBe("image/jpeg");
    const jpg = new Uint8Array(await flip.arrayBuffer());
    expect([jpg[0], jpg[1]]).toEqual([0xff, 0xd8]);
    expect(jpg.byteLength).toBeLessThan(250_000);
    expect((await t.app.request("/v1/spaces/public/editions/2026-11-20")).status).toBe(404);
  });

  it("retracts a fragment into revision 2, switches the pointer and records it (FR-OP-2)", async () => {
    const id = (await t.db.query.fragments.findFirst({ where: eq(fragments.text, "雪夜") }))!.id;
    const res = await retract(
      {
        db: t.db,
        storage: t.storage,
        stage: async () => stage,
        workDir: await mkdtemp(join(tmpdir(), "bind-")),
        skill,
      },
      D,
      id,
      "requested by author",
    );
    expect(res.revision).toBe(2);
    expect(await t.storage.get(`editions/${D}/r2/flip.jpg`)).not.toBeNull();
    expect(await t.db.query.editions.findFirst({ where: eq(editions.date, D) })).toMatchObject({
      revision: 2,
      specPath: `editions/${D}/r2/spec.json`,
    });
    expect((await t.app.request(`/v1/spaces/public/editions/${D}`)).headers.get("location")).toBe(
      `/cdn/editions/${D}/r2/spec.json`,
    );
    // r1 stays immutable; r2 no longer carries the fragment.
    expect((await t.app.request(`/cdn/editions/${D}/r1/spec.json`)).status).toBe(200);
    const spec = await (await t.app.request(`/cdn/editions/${D}/r2/spec.json`)).text();
    expect(spec).not.toContain("雪夜");
    const r2 = await t.db
      .select()
      .from(placements)
      .where(and(eq(placements.editionDate, D), eq(placements.revision, 2)));
    expect(r2.length).toBeGreaterThan(10);
    expect(r2.some((p) => p.fragmentId === id)).toBe(false);
    const [receipt] = await (await t.app.request(`/v1/receipts?ids=${id}`)).json();
    expect(receipt.status).toBe("rejected");
    const [log] = await t.db.select().from(opsActions).where(eq(opsActions.kind, "retract"));
    expect(log).toMatchObject({
      target: { date: D, fragmentId: id, from: 1, to: 2 },
      note: "requested by author",
    });
  }, 120_000);

  it("backfills flip.jpg for editions published before it existed, once", async () => {
    await t.storage.remove(`editions/${D}/r2/flip.jpg`);
    expect(await backfillFlips(t.db, t.storage, flipImages)).toEqual([D]);
    expect((await t.storage.get(`editions/${D}/r2/flip.jpg`))?.byteLength).toBeGreaterThan(10_000);
    expect(await backfillFlips(t.db, t.storage, flipImages)).toEqual([]);
    const logs = await t.db.select().from(opsActions).where(eq(opsActions.kind, "flip.backfill"));
    expect(logs.map((l) => l.target)).toEqual([{ dates: [D] }]);
  }, 60_000);

  it("publishes a closed page at the hard deadline", async () => {
    const date = "2026-11-28";
    t.clock.set(new Date(lifecycle(date).hardDeadline.getTime() + 1000));
    await tick(t.db, t.clock, t.jobs);
    expect(t.jobs.sent.some((j) => j.name === "closed" && (j.data as { date: string }).date === date)).toBe(
      true,
    );
    expect(await publishClosed(t.db, t.storage, date)).toBe(true);
    const r = await t.app.request(`/v1/spaces/public/editions/${date}`);
    const body = await (await t.app.request(r.headers.get("location")!)).json();
    expect(body).toMatchObject({ closed: true, date, message: expect.any(String) });
    const list = await (await t.app.request("/v1/spaces/public/editions?month=2026-11")).json();
    expect(list[0]).toMatchObject({ date, source: "closed", thumb: null, flip: null });
    // today.png skips closed editions.
    expect((await t.app.request("/v1/spaces/public/today.png")).headers.get("location")).toContain(D);
  });
});

describe("presets from LAYOUT_SKILL_DIR", () => {
  it("falls back to a preset that exists only in the configured skill", async () => {
    const shipped = loadConfig({}).LAYOUT_SKILL_DIR;
    const dir = await mkdtemp(join(tmpdir(), "skill-"));
    await mkdir(join(dir, "presets"));
    for (const f of ["SKILL.md", "editor.json"]) await copyFile(join(shipped, f), join(dir, f));
    const any = JSON.parse(await readFile(join(shipped, "presets", "bing-numeral-cloud.json"), "utf8"));
    await writeFile(join(dir, "presets", "only-here.json"), JSON.stringify({ ...any, id: "only-here" }));
    const date = "2026-11-30";
    await seedEdition(t.db, date, "p");
    // An editor that never submits forces the fallback, which may only pick from the configured skill.
    const summary = await bindAndPublish(
      {
        db: t.db,
        storage: t.storage,
        model: fakeEditor([]),
        skill: loadSkill(loadConfig({ LAYOUT_SKILL_DIR: dir }).LAYOUT_SKILL_DIR),
        stage: async () => stage,
        workDir: await mkdtemp(join(tmpdir(), "bind-")),
      },
      date,
    );
    expect(summary).toMatchObject({ source: "preset", presetId: "only-here" });
  }, 180_000);
});
