import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { goldenCheck } from "@sometimes/fixtures/golden";
import { BACKGROUND_DEFS, background } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { type Ctx, drawBackground, presetColors } from "./index";

/**
 * Readers redraw published pages with the current code, so a published generator id must keep
 * drawing exactly the same picture. Each id's example is pinned by its pixel hash in golden.json:
 * unpublished ids may be re-recorded (UPDATE_GOLDEN=1), frozen ones never (add "xxx@2" instead).
 */
const FILE = resolve(import.meta.dirname, "golden.json");

function hash(d: (typeof BACKGROUND_DEFS)[number]) {
  const [w, h] = [180, 300];
  const ctx = createCanvas(w, h).getContext("2d");
  drawBackground(ctx as unknown as Ctx, background.parse({ generator: d.id, params: d.example.params }), {
    w,
    h,
    seed: "golden",
    theme: presetColors(d.example.theme),
    hours: Array.from({ length: 24 }, (_, i) => (i * 7) % 11),
    contributors: 50,
  });
  return createHash("sha256")
    .update(ctx.getImageData(0, 0, w, h).data)
    .digest("hex")
    .slice(0, 16);
}

describe("background drawings", () => {
  it("match golden.json (frozen ones locked)", () => {
    const entries = BACKGROUND_DEFS.map((d) => ({ id: d.id, frozen: d.frozen, hash: hash(d) }));
    expect(goldenCheck(FILE, entries)).toEqual([]);
  });
});
