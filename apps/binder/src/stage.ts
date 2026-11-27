import { resolve } from "node:path";
import { type Browser, chromium, type Page } from "@playwright/test";
import type { LayoutRun, LayoutRunner } from "@sometimes/composer";
import type { Dataset } from "@sometimes/fixtures";
import type { LintInput } from "@sometimes/lint";
import { createServer, type ViteDevServer } from "vite";

const PLAYGROUND = resolve(import.meta.dirname, "../../playground");
/** Long side of the preview image sent to the model (03 §3). */
export const PREVIEW_LONG_SIDE = 1024;

export interface EditionConfig {
  date: string;
  n: number;
  dataset?: Dataset;
  headline: { text: string; src: string }[] | null;
  recent: NonNullable<LintInput["recent"]>;
}

export interface Stage {
  page: Page;
  close(): Promise<void>;
}

/** Serve the playground's bind page with Vite and open it in the installed Chrome. */
export async function openStage(): Promise<Stage> {
  const server: ViteDevServer = await createServer({
    root: PLAYGROUND,
    configFile: resolve(PLAYGROUND, "vite.config.ts"),
    logLevel: "error",
    server: { host: "127.0.0.1", port: 5190 },
  });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  let browser: Browser | undefined;
  try {
    browser = await chromium.launch({ channel: "chrome" });
    const page = await browser.newPage({ viewport: { width: 900, height: 1500 }, deviceScaleFactor: 1 });
    await page.goto(`${url}bind.html`);
    await page.waitForSelector("body[data-ready]", { state: "attached", timeout: 60_000 });
    return {
      page,
      async close() {
        await browser?.close();
        await server.close();
      },
    };
  } catch (e) {
    await browser?.close();
    await server.close();
    throw e;
  }
}

/** Downscale a PNG screenshot to a JPEG data URL with the given long side, in the page. */
function toJpeg(page: Page, png: Buffer, longSide: number): Promise<string> {
  return page.evaluate(
    async ([b64, side]) => {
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
      return cv.toDataURL("image/jpeg", 0.85);
    },
    [png.toString("base64"), longSide] as const,
  );
}

/** try_layout on the real stage: render, measure, lint, and optionally an annotated preview. */
export function stageRunner(
  stage: Stage,
  cfg: EditionConfig,
): LayoutRunner & { screenshot(): Promise<Buffer> } {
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
  };
}
