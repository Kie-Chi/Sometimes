import { recentEntry } from "@sometimes/brief";
import type { CompositionInput } from "@sometimes/spec";

export const VARIETY_KEYS = ["hero", "dateStyle", "arrangement", "theme", "background", "fonts"] as const;
export type Used = Record<(typeof VARIETY_KEYS)[number], string>;

/** What an edition's page uses, one string per key ("-" when absent; fonts joined by "+"). */
export function usedOf(doc: CompositionInput): Used {
  const e = recentEntry("", doc);
  return {
    hero: e.hero ?? "-",
    dateStyle: e.dateStyle ?? "-",
    arrangement: e.arrangement ?? "-",
    theme: e.theme ?? "-",
    background: e.background ?? "-",
    fonts: e.fonts?.join("+") ?? "-",
  };
}

/** Per key over consecutive editions: how often each value was used, repeats of the one before, longest run. */
export function variety(rows: Used[]) {
  return Object.fromEntries(
    VARIETY_KEYS.map((k) => {
      const counts: Record<string, number> = {};
      let repeats = 0;
      let run = 0;
      let longestRun = 0;
      rows.forEach((r, i) => {
        counts[r[k]] = (counts[r[k]] ?? 0) + 1;
        run = i && r[k] === rows[i - 1]![k] ? run + 1 : 1;
        if (run > 1) repeats++;
        longestRun = Math.max(longestRun, run);
      });
      return [k, { counts, repeats, longestRun }];
    }),
  ) as Record<
    (typeof VARIETY_KEYS)[number],
    { counts: Record<string, number>; repeats: number; longestRun: number }
  >;
}
