import { existsSync, mkdtempSync, readFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { makeDataset } from "@sometimes/fixtures";
import { loadSkill } from "@sometimes/presets/node";
import { FONT_DEFS, FONT_IDS, fontFile } from "@sometimes/spec";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FONT_DIR, fetchFonts, verified, writeSubsets } from "./fonts";
import { editionFonts, openStage, renderSpec, type Stage, stageRunner } from "./stage";

const fetched = FONT_DEFS.every((f) => existsSync(resolve(FONT_DIR, fontFile(f.id, "ttf"))));
const tmp = () => mkdtempSync(join(tmpdir(), "fonts-"));
const small = FONT_DEFS.at(-1)!;

describe("font files", () => {
  it("accepts only the registered sha256", () => {
    expect(() => verified(small.id, new Uint8Array([1, 2, 3]))).toThrow(/does not match/);
  });

  it.skipIf(!fetched)("fetches only missing files and checks them", async () => {
    expect(await fetchFonts(FONT_DIR, () => Promise.reject(new Error("no network")))).toEqual([]);
    const dir = tmp();
    for (const f of FONT_DEFS.slice(0, -1))
      symlinkSync(resolve(FONT_DIR, fontFile(f.id, "ttf")), resolve(dir, fontFile(f.id, "ttf")));
    const file = readFileSync(resolve(FONT_DIR, fontFile(small.id, "ttf")));
    const urls: string[] = [];
    const got = await fetchFonts(dir, async (u) => {
      urls.push(u);
      return new Uint8Array(file);
    });
    expect(got).toEqual([small.id]);
    expect(urls).toEqual([small.source.url]);
    await expect(fetchFonts(tmp(), async () => new Uint8Array([0]))).rejects.toThrow(/sha256/);
  });

  it.skipIf(!fetched)("cuts small woff2 subsets with only the given characters", async () => {
    const out = tmp();
    const fonts = await writeSubsets({ [FONT_IDS[0]]: "07有时十二月" }, out);
    const sub = readFileSync(resolve(out, fonts[FONT_IDS[0]]!));
    expect(sub.subarray(0, 4).toString("latin1")).toBe("wOF2");
    expect(sub.length).toBeLessThan(40_000);
  });
});

/** Share of pixels that differ between two PNGs of the same size, and the largest difference. */
async function diff(stage: Stage, x: Buffer, y: Buffer) {
  return stage.page.evaluate(
    async ([x, y]) => {
      const load = (b64: string) =>
        new Promise<HTMLImageElement>((ok) => {
          const i = new Image();
          i.onload = () => ok(i);
          i.src = `data:image/png;base64,${b64}`;
        });
      const px = (i: HTMLImageElement) => {
        const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height });
        const g = c.getContext("2d")!;
        g.drawImage(i, 0, 0);
        return g.getImageData(0, 0, i.width, i.height).data;
      };
      const [A, B] = (await Promise.all([load(x), load(y)])).map(px) as [
        Uint8ClampedArray,
        Uint8ClampedArray,
      ];
      let n = 0;
      let max = 0;
      for (let i = 0; i < A.length; i += 4) {
        const d = Math.max(
          Math.abs(A[i]! - B[i]!),
          Math.abs(A[i + 1]! - B[i + 1]!),
          Math.abs(A[i + 2]! - B[i + 2]!),
        );
        if (d) n++;
        max = Math.max(max, d);
      }
      return { share: n / (A.length / 4), max };
    },
    [x.toString("base64"), y.toString("base64")] as const,
  );
}

describe.skipIf(!fetched)("edition fonts", () => {
  let a: Stage;
  let b: Stage;
  beforeAll(async () => {
    [a, b] = await Promise.all([openStage(), openStage()]);
  }, 90_000);
  afterAll(async () => Promise.all([a?.close(), b?.close()]));

  it("draws the same page from its subsets as from the full files", async () => {
    const ds = makeDataset(300);
    const doc = loadSkill().presets[0]!.build(ds.editor);
    const runner = stageRunner(a, { date: ds.date, n: 300, dataset: ds, headline: ds.headline, recent: [] });
    const res = await runner.run(doc, { preview: false, customSrc: {} });
    const full = await runner.screenshot();
    const out = tmp();
    const fonts = await editionFonts(a, out);
    expect(Object.keys(fonts).length).toBeGreaterThan(0);
    for (const rel of Object.values(fonts)) expect(existsSync(resolve(out, rel!))).toBe(true);
    const spec = { ...(res.stage as object), fonts };
    const fromSubsets = await renderSpec(b, spec, out);
    // Same Chrome, the same page: subsetting can move a few antialiased edge pixels of some
    // glyphs by a few levels (seen with kai@1), nothing visible.
    const same = await diff(a, full, fromSubsets);
    expect(same.share).toBeLessThan(0.002);
    expect(same.max).toBeLessThanOrEqual(32);
    // ...and the faces are really used: without them the page falls back to local fonts.
    const { fonts: _, ...local } = spec;
    expect((await diff(a, full, await renderSpec(b, local, out))).share).toBeGreaterThan(0.005);
    // Every text element of the page is drawn with a registered face (the stack parses).
    const families = await a.page.evaluate(() =>
      [...document.querySelectorAll(".sm-layer *")]
        .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
        .map((e) => getComputedStyle(e).fontFamily.split(",")[0]!.trim()),
    );
    expect(families.length).toBeGreaterThan(0);
    expect(families.filter((f) => !/^sm\d+-/.test(f))).toEqual([]);
  }, 120_000);
});
