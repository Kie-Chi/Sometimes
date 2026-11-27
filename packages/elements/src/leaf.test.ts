import { describe, expect, it } from "vitest";
import { nudge } from "./leaf";

const nums = (s: string) => [...s.matchAll(/-?\d+\.\d+/g)].map((m) => Number(m[0]));

describe("live leaf nudge", () => {
  it("is stable per date and key, and differs across keys and days", () => {
    expect(nudge("2026-12-11", "w:雪夜", 2, 1.5, 4)).toBe(nudge("2026-12-11", "w:雪夜", 2, 1.5, 4));
    expect(nudge("2026-12-11", "w:雪夜", 2, 1.5, 4)).not.toBe(nudge("2026-12-11", "w:热汤", 2, 1.5, 4));
    expect(nudge("2026-12-11", "w:雪夜", 2, 1.5, 4)).not.toBe(nudge("2026-12-12", "w:雪夜", 2, 1.5, 4));
  });

  it("stays within its bounds", () => {
    for (let i = 0; i < 500; i++) {
      const [x, y, r] = nums(nudge("2026-12-11", `w:${i}`, 2, 1.5, 4));
      expect(Math.abs(x!)).toBeLessThanOrEqual(2);
      expect(Math.abs(y!)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(r!)).toBeLessThanOrEqual(4);
    }
  });
});
