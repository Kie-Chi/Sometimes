import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { makeDataset, SCALES, textOf } from "@sometimes/fixtures";
import { loadSkill } from "@sometimes/presets/node";

const PRESETS = loadSkill().presets;
/** A preset by id (the list is sorted by id, so tests name the one they mean). */
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;

const OUT = resolve(import.meta.dirname, "../../../out/png");
mkdirSync(OUT, { recursive: true });

interface Result {
  ok: boolean;
  issues: { rule: string; layer: string; detail: string }[];
}

async function open(page: Page, preset: string, n: number, headline = ""): Promise<Result> {
  await page.goto(`/render.html?preset=${preset}&n=${n}${headline && `&headline=${headline}`}`);
  await page.waitForSelector("body[data-ready]");
  return page.evaluate(() => (window as unknown as { __result: Result }).__result);
}

// Ink presets need a handwritten character; days without one never offer them (presetsFor).
for (const p of PRESETS)
  for (const n of SCALES.filter((n) => !p.ink || makeDataset(n).inks.length))
    test(`${p.id} @ ${n} passes lint and renders a PNG`, async ({ page }) => {
      const res = await open(page, p.id, n);
      // L7 compares with recent editions, which the fixtures do not have.
      expect(res.issues.filter((i) => i.rule !== "L7")).toEqual([]);
      await page.locator(".sm-wrap").screenshot({ path: resolve(OUT, `${p.id}-${n}.png`) });
    });

// The headline step may pick up to LIMITS.headlineChars characters; every preset must hold the longest.
for (const p of PRESETS.filter((p) =>
  p.build(textOf(makeDataset(300))).layers.some((l) => l.type === "headline"),
))
  test(`${p.id} holds the longest headline`, async ({ page }) => {
    const res = await open(page, p.id, 300, "long");
    await page.locator(".sm-wrap").screenshot({ path: resolve(OUT, `${p.id}-long.png`) });
    expect(res.issues.filter((i) => i.rule !== "L7")).toEqual([]);
  });

test("renders identically for the same seed", async ({ page }) => {
  await open(page, preset("bing-numeral-cloud").id, 300);
  const a = await page.locator(".sm-wrap").screenshot();
  await open(page, preset("bing-numeral-cloud").id, 300);
  const b = await page.locator(".sm-wrap").screenshot();
  expect(b.equals(a)).toBe(true);
});

test("reports lint issues for the failing round", async ({ page }) => {
  const res = await open(page, "moon-round-1", 300);
  // The rules the failing round was written to break (it breaks some skeleton rules too).
  expect(new Set(res.issues.filter((i) => /^L([1-9]|1[01])$/.test(i.rule)).map((i) => i.rule))).toEqual(
    new Set(["L2", "L3", "L4", "L5"]),
  );
});
