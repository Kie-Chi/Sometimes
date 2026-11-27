import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { BACKGROUND_DEFS, background } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { type Ctx, drawBackground, presetColors } from "./index";

/**
 * Published pages are redrawn by clients with the current code, so a generator id must keep drawing
 * exactly the same picture. Each id's example is pinned by its pixel hash in golden.json.
 * A new generator: run with UPDATE_GOLDEN=1 once to record it. A changed drawing: add a new
 * version (e.g. "inkflow@2") instead of editing the published one.
 */
const FILE = resolve(import.meta.dirname, "golden.json");
const golden: Record<string, string> = JSON.parse(readFileSync(FILE, "utf8"));
const update = process.env.UPDATE_GOLDEN === "1";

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

describe("published drawings stay the same", () => {
  it.each(BACKGROUND_DEFS.map((d) => [d.id, d] as const))("%s", (id, d) => {
    const got = hash(d);
    if (update) golden[id] = got;
    else
      expect(
        got,
        golden[id]
          ? `${id} draws differently: publish the change as a new version`
          : `record ${id}: UPDATE_GOLDEN=1`,
      ).toBe(golden[id]);
  });

  it("lists no removed generator", () => {
    if (update) writeFileSync(FILE, `${JSON.stringify(golden, null, 2)}\n`);
    const ids = new Set<string>(BACKGROUND_DEFS.map((d) => d.id));
    expect(Object.keys(golden).filter((k) => !ids.has(k))).toEqual([]);
  });
});
