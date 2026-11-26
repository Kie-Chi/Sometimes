import { createCanvas } from "@napi-rs/canvas";
import { background, MIN_CONTRAST, THEME_PRESETS as NAMES } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { type Ctx, contrast, drawBackground, resolveTheme, THEME_PRESETS } from "./index";

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

const render = (bg: unknown, seed: string, w = 180, h = 300) => {
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext("2d");
  drawBackground(ctx as unknown as Ctx, background.parse(bg), {
    w,
    h,
    seed,
    theme: THEME_PRESETS.paper,
    hours: Array.from({ length: 24 }, (_, i) => i),
    contributors: 50,
  });
  return new Uint8Array(ctx.getImageData(0, 0, w, h).data);
};

describe("themes", () => {
  it.each(NAMES)("preset %s has readable text colors", (name) => {
    const t = THEME_PRESETS[name];
    for (const c of [t.ink, t.muted, t.accent])
      expect(contrast(c, t.paper)).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });

  it.each(["#f6f1e7", "#dfe8f0", "#f4e1e1", "#14202b", "#2b1d2f", "#808080"])(
    "derives a readable theme from %s",
    (base) => {
      const t = resolveTheme({ base });
      for (const c of [t.ink, t.muted, t.accent])
        expect(contrast(c, t.paper)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    },
  );

  it("keeps the base as paper and respects the accent hue", () => {
    const t = resolveTheme({ base: "#dfe8f0", accent: "#1f6fd1" });
    expect(t.paper).toBe("#dfe8f0");
    expect(t.preset).toBeUndefined();
    expect(resolveTheme({ preset: "night" })).toMatchObject({ preset: "night", paper: "#1f252d" });
    const re = resolveTheme({ preset: "paper", accent: "#ff9900" });
    expect(contrast(re.accent, re.paper)).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });
});

describe("generators", () => {
  it.each([
    { generator: "plain@1" },
    { generator: "inkflow@1", params: { density: 0.6, flow: 30 } },
    { generator: "ripple@1", params: { center: [0.8, 0.6] } },
    { generator: "grain@1", params: { grid: 60 } },
    { generator: "stars@1" },
  ])("$generator is deterministic per seed", (bg) => {
    const a = render(bg, "public|2026-11-27");
    expect(same(render(bg, "public|2026-11-27"), a)).toBe(true);
    expect(same(render(bg, "public|2026-11-28"), a)).toBe(false);
  });
});

describe("recipe@1", () => {
  const all = {
    generator: "recipe@1",
    params: {
      layers: [
        { el: "wash", from: "paper", to: "accent", angle: 60, opacity: 0.3 },
        { el: "glow", color: "#e0a33a", at: [0.3, 0.2], radius: 0.5 },
        { el: "lines", angle: 30, gap: 18 },
        { el: "flow", count: 200, length: 16 },
        { el: "rings", at: [0.8, 0.9], count: 10, byHours: true },
        { el: "dots", gap: 20, jitter: 0.8 },
        { el: "grid", cell: 40 },
        { el: "noise", amount: 0.4 },
      ],
    },
  };

  it("draws every element deterministically per seed", () => {
    const a = render(all, "r1");
    expect(same(a, render(all, "r1"))).toBe(true);
    expect(same(a, render(all, "r2"))).toBe(false);
    expect(same(a, render({ generator: "plain@1" }, "r1"))).toBe(false);
  });

  it("is order-sensitive and layered over the paper", () => {
    const rev = { ...all, params: { layers: [...all.params.layers].reverse() } };
    expect(same(render(all, "r1"), render(rev, "r1"))).toBe(false);
  });

  it.each([
    ["no layers", { layers: [] }],
    ["too many layers", { layers: Array.from({ length: 9 }, () => ({ el: "noise" })) }],
    ["unknown element", { layers: [{ el: "image", href: "x.png" }] }],
    ["extra key", { layers: [{ el: "glow", url: "http://x" }] }],
    ["non-theme color", { layers: [{ el: "glow", color: "url(#a)" }] }],
    ["color name", { layers: [{ el: "lines", color: "red" }] }],
    ["too many flow lines", { layers: [{ el: "flow", count: 5000 }] }],
    ["too many rings", { layers: [{ el: "rings", count: 99 }] }],
    ["opaque overlay", { layers: [{ el: "dots", opacity: 0.9 }] }],
  ])("rejects %s", (_name, params) => {
    expect(background.safeParse({ generator: "recipe@1", params }).success).toBe(false);
  });
});
