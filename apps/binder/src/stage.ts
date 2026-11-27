import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { type Browser, chromium, type Page } from "@playwright/test";
import type { LayoutRun, LayoutRunner } from "@sometimes/composer";
import type { LintInput } from "@sometimes/lint";
import { type Dataset, type FontId, fontFile } from "@sometimes/spec";
import { FONT_DIR, writeSubsets } from "./fonts";

/** Where the stage page is built (apps/binder/stage/vite.config.ts). */
export const STAGE_DIST = resolve(import.meta.dirname, "../stage/dist");
/** A reserved origin the stage page is served under (never resolved over the network). */
const ORIGIN = "http://stage.invalid/";
/** Long side of the preview image sent to the model (03 §3). */
export const PREVIEW_LONG_SIDE = 1024;

export interface EditionConfig {
  date: string;
  n: number;
  dataset: Dataset;
  headline: { text: string; src: string }[] | null;
  recent: NonNullable<LintInput["recent"]>;
}

export interface Stage {
  page: Page;
  /** Where the full font files are read from. */
  fontDir: string;
  close(): Promise<void>;
}

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

/**
 * Headless Chrome for every rendered image. GPU rasterization made antialiased text edges depend on
 * what the page drew before (1/255 off on a few pixels), so images are rasterized on the CPU (NFR-4).
 */
export const CHROME = { channel: "chrome", args: ["--disable-gpu-rasterization"] };

/**
 * Open the built stage page (stage/dist, from `pnpm --filter @sometimes/binder build`) in the
 * installed Chrome. Files are served to the page through request interception, so no port is used
 * and several stages can run side by side.
 */
export async function openStage(dist: string = STAGE_DIST, fontDir: string = FONT_DIR): Promise<Stage> {
  if (!existsSync(resolve(dist, "index.html")))
    throw new Error(`stage page not built in ${dist}: run pnpm --filter @sometimes/binder build`);
  const browser: Browser = await chromium.launch(CHROME);
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 1500 }, deviceScaleFactor: 1 });
    await page.route(`${ORIGIN}**`, async (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      // Full font files come from the font directory, everything else from the built page.
      const [root, rel] = path.startsWith("/fonts/") ? [fontDir, path.slice(6)] : [dist, path];
      const file = resolve(root, `.${rel}`);
      if (!file.startsWith(root) || !existsSync(file)) return route.fulfill({ status: 404 });
      await route.fulfill({
        body: await readFile(file),
        contentType: TYPES[extname(file)] ?? "application/octet-stream",
      });
    });
    await page.goto(`${ORIGIN}index.html`);
    await page.waitForSelector("body[data-ready]", { state: "attached", timeout: 60_000 });
    return { page, fontDir, close: () => browser.close() };
  } catch (e) {
    await browser.close();
    throw e;
  }
}

/** Downscale a PNG screenshot to a JPEG data URL with the given long side, in the page. */
function toJpeg(page: Page, png: Buffer, longSide: number, quality = 0.85): Promise<string> {
  return page.evaluate(
    async ([b64, side, q]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const k = side / Math.max(img.naturalWidth, img.naturalHeight);
      const cv = document.createElement("canvas");
      cv.width = Math.round(img.naturalWidth * k);
      cv.height = Math.round(img.naturalHeight * k);
      const x = cv.getContext("2d")!;
      x.imageSmoothingQuality = "high";
      x.drawImage(img, 0, 0, cv.width, cv.height);
      return cv.toDataURL("image/jpeg", q);
    },
    [png.toString("base64"), longSide, quality] as const,
  );
}

/** try_layout on the real stage: render, measure, lint, and optionally an annotated preview. */
export function stageRunner(
  stage: Stage,
  cfg: EditionConfig,
): LayoutRunner & { screenshot(): Promise<Buffer>; flip(): Promise<Buffer> } {
  const { page } = stage;
  return {
    async run(doc, opts): Promise<LayoutRun> {
      const res = await page.evaluate(
        ([c, d, o]) =>
          (window as unknown as { __bind: { run(...a: unknown[]): Promise<LayoutRun> } }).__bind.run(c, d, o),
        [cfg, doc, opts] as const,
      );
      if (opts.preview) {
        const png = await page.locator(".sm-wrap").screenshot({ type: "png" });
        res.preview = await toJpeg(page, png, PREVIEW_LONG_SIDE);
      }
      return res;
    },
    screenshot: () => page.locator(".sm-wrap").screenshot({ type: "png" }),
    flip: async () => flipJpeg(page, await page.locator(".sm-wrap").screenshot({ type: "png" })),
  };
}

/**
 * Fonts of a stored spec as the stage can load them: subsets found beside the spec (`dir`) inline,
 * others from the full files they were cut from (same glyphs, same drawing).
 */
function stageFonts(fonts: Record<string, string>, dir?: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fonts).map(([id, rel]) => {
      if (/^(https?|data):/.test(rel)) return [id, rel];
      const file = dir ? resolve(dir, rel) : "";
      return [
        id,
        file && existsSync(file)
          ? `data:font/woff2;base64,${readFileSync(file).toString("base64")}`
          : `fonts/${fontFile(id as FontId, "ttf")}`,
      ];
    }),
  );
}

/** Screenshot a stored page spec (spec.json, its relative files under `dir`) on the stage. */
export async function renderSpec(stage: Stage, spec: unknown, dir?: string): Promise<Buffer> {
  const s = spec as { fonts?: Record<string, string> };
  await stage.page.evaluate(
    (s) => (window as unknown as { __bind: { render(s: unknown): Promise<void> } }).__bind.render(s),
    s.fonts ? { ...s, fonts: stageFonts(s.fonts, dir) } : s,
  );
  return stage.page.locator(".sm-wrap").screenshot({ type: "png" });
}

/** Cut font subsets of the page now on the stage into `<out>/fonts/`; returns the spec's `fonts`. */
export async function editionFonts(stage: Stage, out: string) {
  const usage = await stage.page.evaluate(() =>
    (window as unknown as { __bind: { fontUsage(): Record<string, string> } }).__bind.fontUsage(),
  );
  return writeSubsets(usage as Partial<Record<FontId, string>>, out, stage.fontDir);
}

/** Long side of flip.jpg, the image the site calendar turns while flipping (FR-AR-2). */
export const FLIP_LONG_SIDE = 1000;

async function flipJpeg(page: Page, png: Buffer): Promise<Buffer> {
  const url = await toJpeg(page, png, FLIP_LONG_SIDE, 0.72);
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

/**
 * Screenshot one element of a page served by `handle` (no network: every request goes through it).
 * Used for the live leaf image, which the server renders with its own elements bundle.
 */
export async function shootElement(opts: {
  url: string;
  handle: (req: Request) => Promise<Response>;
  selector: string;
  /** JS expression that becomes truthy once the element is ready. */
  ready: string;
  width: number;
}): Promise<Buffer> {
  const browser = await chromium.launch(CHROME);
  try {
    const page = await browser.newPage({ viewport: { width: opts.width, height: 800 } });
    await page.route("**/*", async (route) => {
      const r = route.request();
      const body = r.postDataBuffer();
      const res = await opts.handle(
        new Request(r.url(), {
          method: r.method(),
          headers: r.headers(),
          ...(body ? { body: new Uint8Array(body) } : {}),
        }),
      );
      await route.fulfill({
        status: res.status,
        headers: Object.fromEntries(res.headers),
        body: Buffer.from(await res.arrayBuffer()),
      });
    });
    await page.goto(opts.url);
    await page.waitForFunction(opts.ready, null, { timeout: 15_000 });
    await page.evaluate("document.fonts.ready");
    return await page.locator(opts.selector).screenshot({ type: "png" });
  } finally {
    await browser.close();
  }
}

/** Make flip.jpg images for already stored story.png files (backfill), in one headless Chrome. */
export async function flipImages(pngs: Buffer[]): Promise<Buffer[]> {
  const browser = await chromium.launch(CHROME);
  try {
    const page = await browser.newPage();
    const out: Buffer[] = [];
    for (const png of pngs) out.push(await flipJpeg(page, png));
    return out;
  } finally {
    await browser.close();
  }
}
