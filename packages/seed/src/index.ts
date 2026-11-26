import { uniformFloat64 } from "pure-rand/distribution/uniformFloat64";
import { xoroshiro128plus } from "pure-rand/generator/xoroshiro128plus";

/** 32-bit FNV-1a hash of the joined parts; used to turn labels into seeds. */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const ch of parts.join("|")) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface Random {
  /** Uniform float in [0, 1). */
  (): number;
  readonly seed: number;
  /** Uniform float in [min, max). */
  range(min: number, max: number): number;
  /** Uniform integer in [min, max]. */
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  /** Fisher–Yates shuffle of a copy. */
  shuffle<T>(items: readonly T[]): T[];
  /** Independent stream derived from this seed and a label, so subsystems never share draws. */
  fork(label: string): Random;
}

/** Seeded random stream; the only source of randomness for layout and backgrounds (NFR-4). */
export function createRandom(seed: number | string): Random {
  const s = typeof seed === "number" ? seed >>> 0 : hashSeed(seed);
  const gen = xoroshiro128plus(s);
  // The first outputs of small seeds are poorly mixed; discard a few.
  for (let i = 0; i < 4; i++) gen.next();
  const r = (() => uniformFloat64(gen)) as Random;
  Object.assign(r, {
    seed: s,
    range: (min: number, max: number) => min + (max - min) * r(),
    int: (min: number, max: number) => min + Math.floor(r() * (max - min + 1)),
    pick: <T>(items: readonly T[]) => items[Math.floor(r() * items.length)]!,
    shuffle: <T>(items: readonly T[]) => {
      const a = [...items];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j]!, a[i]!];
      }
      return a;
    },
    fork: (label: string) => createRandom(hashSeed(s, label)),
  });
  return r;
}
