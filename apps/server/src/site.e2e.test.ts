import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { serve } from "@hono/node-server";
import { type Browser, chromium, type Page } from "@playwright/test";
import { lifecycle } from "@sometimes/almanac";
import { fakeEditor, openStage } from "@sometimes/binder";
import { loadPresets } from "@sometimes/presets/node";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fragments } from "./db/schema";
import { tick } from "./lifecycle";
import { moderateFragment } from "./moderate-job";
import { bindAndPublish } from "./publish";
import { ensureHomeSite } from "./site";
import { testApp } from "./test-app";
import { seedEdition } from "./test-seed";

const presets = loadPresets();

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
  for (const args of [[], ["-c", "vite.calendar.config.ts"]])
    execFileSync("npx", ["vite", "build", "--logLevel", "error", ...args], {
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
  const T = { timeout: 5000 };
  const gz = (f: string) => gzipSync(readFileSync(join(ELEMENTS, "dist", f)), { level: 9 }).byteLength;
  const label = () => page.locator("sometimes-calendar .date").textContent();
  const leaf = () => page.locator("sometimes-page .leaf").textContent();

  it("ships the element bundle within 35 KB gzipped (NFR-1); the calendar is site-only", async () => {
    expect(gz("sometimes.js")).toBeLessThanOrEqual(35 * 1024);
    expect(readFileSync(join(ELEMENTS, "dist/sometimes.js"), "utf8")).not.toContain("sometimes-calendar");
    expect(gz("calendar.js")).toBeLessThanOrEqual(40 * 1024);
    expect((await fetch(`${base}/calendar.js`)).status).toBe(200);
  });

  it("shows the live page and submits a word and handwriting", async () => {
    await page.goto(base);
    await expect.poll(() => page.locator("sometimes-page .lm").textContent(), T).toContain("今天");
    await expect.poll(() => page.locator("sometimes-page .lq").textContent(), T).toMatch(/\S/);
    await expect.poll(label, T).toBe("十一月二十七日 · 今天");
    // No sunrise or sunset times, and no duplicate leaf inside the form.
    expect(await leaf()).not.toMatch(/日落|日出/);
    expect(await page.locator("sometimes-submit .leaf").count()).toBe(0);
    // Nothing published yet: today is the first sheet.
    expect(await page.getByRole("button", { name: "前一天" }).isDisabled()).toBe(true);
    await page.screenshot({ path: join(SHOTS, "site-live.png") });

    await page.getByPlaceholder("一个词").fill("雪夜");
    await page.getByRole("button", { name: "投递" }).click();
    await expect.poll(() => page.locator("sometimes-submit li").first().textContent()).toContain("审核中");

    await page.getByRole("tab", { name: "字" }).click();
    const cell = await page.locator("sometimes-submit .cell").first().boundingBox();
    await page.mouse.move(cell!.x + 20, cell!.y + 30);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(cell!.x + 20 + i * 6, cell!.y + 30 + i * 4);
    await page.mouse.up();
    await page.getByRole("button", { name: "投递" }).click();
    await expect.poll(() => page.locator("sometimes-submit li").count()).toBe(2);
    await expect.poll(() => page.locator("sometimes-submit li").first().textContent()).toContain("1 个字");

    await drain();
    t.clock.advance(31_000); // past the live snapshot's 30 s cache
    await page.reload();
    // Live page: the reviewed word is in today's hot words.
    await expect.poll(() => page.locator("sometimes-page .words").textContent()).toContain("雪夜");
    await expect
      .poll(() => page.locator("sometimes-submit li").allTextContents())
      .toEqual([expect.stringContaining("已收录"), expect.stringContaining("已收录")]);
  });

  it("embeds the submit widget with the live leaf above the form", async () => {
    const embed = await browser.newPage({ viewport: { width: 360, height: 1000 } });
    await embed.route(`${base}/embed.html`, (r) =>
      r.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta charset=utf-8><script type=module src="/sometimes.js"></script>
          <body style="margin:16px;background:#fff"><sometimes-submit api="/" site-key="pk_home"></sometimes-submit>
          <sometimes-submit id=bare page="off" api="/" site-key="pk_home"></sometimes-submit></body>`,
      }),
    );
    await embed.goto(`${base}/embed.html`);
    const words = embed.locator("sometimes-submit:not(#bare) .leaf .words");
    await expect.poll(() => words.textContent(), T).toContain("雪夜");
    expect(await embed.locator("#bare .leaf").count()).toBe(0);
    await embed.screenshot({ path: join(SHOTS, "embed-submit.png"), fullPage: true });
    await embed.close();
  });

  it("flips forward to tomorrow and submits for the next edition (BR-3a)", async () => {
    await page.getByRole("button", { name: "后一天" }).click();
    await expect.poll(label, T).toBe("十一月二十八日 · 明天");
    await expect.poll(() => page.locator("sometimes-page .lm").textContent(), T).toContain("明天");
    expect(await page.getByRole("button", { name: "后一天" }).isDisabled()).toBe(true);
    await page.getByPlaceholder("一个词").fill("早安");
    await page.getByRole("button", { name: "投递" }).click();
    await expect.poll(() => page.locator("sometimes-submit li").first().textContent()).toContain("早安");
    const row = await t.db.query.fragments.findFirst({ where: eq(fragments.text, "早安") });
    expect(row?.editionDate).toBe("2026-11-28");
    await page.mouse.click(5, 5); // arrow keys are ignored while typing
    await page.keyboard.press("ArrowLeft");
    await expect.poll(label, T).toBe("十一月二十七日 · 今天");
    await expect.poll(() => page.locator("sometimes-calendar .sheet").count()).toBe(0);
  });

  it("shows the sealed page, finds my fragment and shows its source", async () => {
    await drain();
    await seedEdition(t.db, D);
    t.clock.set(new Date(lifecycle(D).sealsAt.getTime() + 60_000));
    await tick(t.db, t.clock, t.jobs);
    await page.goto(base);
    await expect.poll(leaf, T).toContain("正在装订");
    const stage = await openStage();
    try {
      await bindAndPublish(
        {
          db: t.db,
          storage: t.storage,
          model: fakeEditor(presets),
          presets,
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
    // Turn to tomorrow, then 找到它 turns the calendar back to the fragment's page.
    await page.getByRole("button", { name: "后一天" }).click();
    await expect.poll(label, T).toBe("十一月二十八日 · 明天");
    await mine.getByRole("button", { name: "找到" }).click();
    await expect.poll(label, T).toBe("十一月二十七日 · 今天");
    await page.locator("sometimes-page .sm-ring").first().waitFor();
    await page.screenshot({ path: join(SHOTS, "site-locate.png") });

    const id = (await t.db.query.fragments.findFirst({ where: eq(fragments.text, "雪夜") }))!.id;
    await page.locator(`sometimes-page [data-src~="${id}"]`).first().dispatchEvent("click");
    await expect
      .poll(() => page.locator("sometimes-page .pop").textContent())
      .toMatch(/11-27 1\d:\d\d 投递 · 来自 有时/);
  }, 240_000);

  it("jumps through the date picker and back to today with the flip images", async () => {
    await page.locator("sometimes-calendar .date").click();
    await expect.poll(() => page.locator("sometimes-calendar .grid button.on").count()).toBe(2);
    await page.locator("sometimes-calendar .grid button", { hasText: /^28$/ }).click();
    await expect.poll(label, T).toBe("十一月二十八日 · 明天");
    await page.locator("sometimes-calendar .date").click();
    await page.getByRole("button", { name: "回到今天" }).click();
    await expect.poll(label, T).toBe("十一月二十七日 · 今天");
    await page.locator("sometimes-page .sm-stage").waitFor();
    await expect.poll(() => page.locator("sometimes-calendar .sheet").count()).toBe(0);
    expect(await page.locator("sometimes-calendar .under").isHidden()).toBe(true);
    await page.screenshot({ path: join(SHOTS, "site-calendar.png") });
  }, 60_000);
});
