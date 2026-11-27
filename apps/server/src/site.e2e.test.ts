import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { serve } from "@hono/node-server";
import { type Browser, chromium, type Page } from "@playwright/test";
import { lifecycle } from "@sometimes/almanac";
import { allPresets, fakeEditor, openStage } from "@sometimes/binder";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fragments } from "./db/schema";
import { tick } from "./lifecycle";
import { moderateFragment } from "./moderate-job";
import { bindAndPublish } from "./publish";
import { ensureHomeSite } from "./site";
import { testApp } from "./test-app";
import { seedEdition } from "./test-seed";

const ROOT = resolve(import.meta.dirname, "../../..");
const ELEMENTS = resolve(ROOT, "packages/elements");
const SHOTS = resolve(ROOT, ".pi/shots/d4");
const D = "2026-11-27";

let t: Awaited<ReturnType<typeof testApp>>;
let server: ReturnType<typeof serve>;
let browser: Browser;
let page: Page;
let base = "";

/** Run pending moderation jobs the way the worker would. */
async function drain() {
  const ids = t.jobs.sent.filter((j) => j.name === "moderate").map((j) => (j.data as { id: string }).id);
  t.jobs.sent = t.jobs.sent.filter((j) => j.name !== "moderate");
  for (const id of ids) await moderateFragment(t.db, t.deps.moderation, id);
}

beforeAll(async () => {
  execFileSync("npx", ["vite", "build", "--logLevel", "error"], {
    cwd: ELEMENTS,
    env: { ...process.env, NODE_ENV: "production" },
  });
  t = await testApp({
    now: "2026-11-27T02:00:00Z",
    site: { key: "pk_home", js: join(ELEMENTS, "dist/sometimes.js") },
  });
  await new Promise<void>((ok) => {
    server = serve({ fetch: t.app.fetch, port: 0, hostname: "127.0.0.1" }, () => ok());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await ensureHomeSite(t.db, "pk_home", base);
  await tick(t.db, t.clock, t.jobs);
  browser = await chromium.launch({ channel: "chrome" });
  page = await browser.newPage({ viewport: { width: 560, height: 1100 } });
  // The virtual clock jumps hours at a time; the 30 s HTTP cache would hide that.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  mkdirSync(SHOTS, { recursive: true });
}, 120_000);

afterAll(async () => {
  await browser?.close();
  server?.close();
  await t?.close();
});

describe("site page and elements", () => {
  it("ships the element bundle within 35 KB gzipped (NFR-1)", () => {
    expect(
      gzipSync(readFileSync(join(ELEMENTS, "dist/sometimes.js")), { level: 9 }).byteLength,
    ).toBeLessThanOrEqual(35 * 1024);
  });

  it("shows the live page and submits a word and handwriting", async () => {
    await page.goto(base);
    await expect.poll(() => page.locator("sometimes-page .card").textContent()).toContain("今日一问");
    await expect.poll(() => page.locator("nav span").textContent()).toBe(`${D} · 今天`);
    await page.screenshot({ path: join(SHOTS, "site-live.png") });

    await page.getByPlaceholder("1–8 个字").fill("雪夜");
    await page.getByRole("button", { name: "投递" }).click();
    await expect.poll(() => page.locator("sometimes-submit li").first().textContent()).toContain("审核中");

    await page.getByRole("button", { name: "写个字" }).click();
    const cell = await page.locator("sometimes-submit .cell").first().boundingBox();
    await page.mouse.move(cell!.x + 20, cell!.y + 30);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(cell!.x + 20 + i * 6, cell!.y + 30 + i * 4);
    await page.mouse.up();
    await page.getByRole("button", { name: "投递" }).click();
    await expect.poll(() => page.locator("sometimes-submit li").count()).toBe(2);
    await expect.poll(() => page.locator("sometimes-submit li").first().textContent()).toContain("手写 1 格");

    await drain();
    t.clock.advance(31_000); // past the live snapshot's 30 s cache
    await page.reload();
    // Live page: the reviewed word is in today's hot words.
    await expect.poll(() => page.locator("sometimes-page .words").textContent()).toContain("雪夜");
    await expect
      .poll(() => page.locator("sometimes-submit li").allTextContents())
      .toEqual([expect.stringContaining("已收录"), expect.stringContaining("已收录")]);
  });

  it("flips forward to tomorrow and submits for the next edition (BR-3a)", async () => {
    await page.getByRole("button", { name: "后一天" }).click();
    await expect.poll(() => page.locator("sometimes-page .card").textContent()).toContain("明日一问");
    expect(await page.getByRole("button", { name: "后一天" }).isDisabled()).toBe(true);
    await page.getByPlaceholder("1–8 个字").fill("早安");
    await page.getByRole("button", { name: "投递" }).click();
    await expect.poll(() => page.locator("sometimes-submit li").first().textContent()).toContain("早安");
    const row = await t.db.query.fragments.findFirst({ where: eq(fragments.text, "早安") });
    expect(row?.editionDate).toBe("2026-11-28");
    await page.getByRole("button", { name: "前一天" }).click();
    await page.getByRole("button", { name: "前一天" }).click();
    await expect.poll(() => page.locator("sometimes-page .card").textContent()).toContain("这一天没有出版");
  });

  it("shows the sealed page, finds my fragment and shows its source", async () => {
    await drain();
    await seedEdition(t.db, D);
    t.clock.set(new Date(lifecycle(D).sealsAt.getTime() + 60_000));
    await tick(t.db, t.clock, t.jobs);
    await page.goto(base);
    await expect.poll(() => page.locator("sometimes-page .card").textContent()).toContain("正在装订");
    const stage = await openStage();
    try {
      await bindAndPublish(
        {
          db: t.db,
          storage: t.storage,
          model: fakeEditor(allPresets()),
          stage: async () => stage,
          workDir: mkdtempSync(join(tmpdir(), "bind-")),
        },
        D,
      );
    } finally {
      await stage.close();
    }
    await page.reload();
    await page.locator("sometimes-page .sm-stage").waitFor();
    const mine = page.locator("sometimes-submit li", { hasText: "雪夜" });
    await expect.poll(() => mine.textContent()).toContain("在页上");
    await page.screenshot({ path: join(SHOTS, "site-sealed.png") });
    await mine.getByRole("button", { name: "找到它" }).click();
    await page.locator("sometimes-page .sm-ring").first().waitFor();
    await page.screenshot({ path: join(SHOTS, "site-locate.png") });

    const id = (await t.db.query.fragments.findFirst({ where: eq(fragments.text, "雪夜") }))!.id;
    await page.locator(`sometimes-page [data-src~="${id}"]`).first().dispatchEvent("click");
    await expect
      .poll(() => page.locator("sometimes-page .pop").textContent())
      .toMatch(/11-27 1\d:\d\d 投递 · 来自 有时/);
  }, 240_000);
});
