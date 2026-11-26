import { describe, expect, it } from "vitest";
import { createRandom, hashSeed } from "./index";

describe("seed", () => {
  it("is deterministic per seed and differs across seeds", () => {
    const a = createRandom("public|2026-11-27");
    const b = createRandom("public|2026-11-27");
    const c = createRandom("public|2026-11-28");
    const xs = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(xs);
    expect(Array.from({ length: 5 }, c)).not.toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  it("forks independent streams regardless of draw order", () => {
    const a = createRandom(7);
    a();
    a();
    expect(a.fork("field")()).toBe(createRandom(7).fork("field")());
    expect(createRandom(7).fork("field")()).not.toBe(createRandom(7).fork("bg")());
  });

  it("provides helpers", () => {
    const r = createRandom(1);
    for (let i = 0; i < 100; i++) {
      const n = r.int(2, 4);
      expect(n >= 2 && n <= 4 && Number.isInteger(n)).toBe(true);
    }
    expect(r.shuffle([1, 2, 3, 4]).sort()).toEqual([1, 2, 3, 4]);
    expect(hashSeed("a", 1)).toBe(hashSeed("a|1"));
  });
});
