import { createRandom, type Random } from "@sometimes/seed";
import type { Background } from "@sometimes/spec";
import { DRAWERS } from "./generators";
import { type BackgroundContext, type Ctx, fillPaper } from "./paint";

const BY_ID = new Map<string, (x: Ctx, p: unknown, c: BackgroundContext, r: Random) => void>(
  DRAWERS.map((d) => [d.id, d.draw as (x: Ctx, p: unknown, c: BackgroundContext, r: Random) => void]),
);

/**
 * Paint a background onto a `w x h` context. Deterministic per seed. Custom backgrounds are images
 * and are drawn by the caller; here only the paper is filled for them.
 */
export function drawBackground(x: Ctx, bg: Background, c: BackgroundContext): void {
  const r = createRandom(c.seed).fork("background");
  if (bg.generator === "custom") {
    fillPaper(x, c);
    return;
  }
  const draw = BY_ID.get(bg.generator);
  if (!draw) throw new Error(`unknown background generator ${bg.generator}`);
  draw(x, bg.params, c, r);
}
