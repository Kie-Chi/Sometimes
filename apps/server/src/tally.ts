/** Fragment fields the tallies need. */
export interface TallyRow {
  type: "word" | "sentence" | "handwriting";
  text: string;
  siteId: string;
}

/**
 * Word frequency (BR-4: recognized handwriting counts as a word) with the BR-7 site cap: with at
 * least 3 source sites, no site contributes more than 40% of any word's weight.
 */
export function wordCounts(rows: readonly TallyRow[]): { text: string; count: number }[] {
  const bySite = new Map<string, Map<string, number>>();
  const sites = new Set<string>();
  for (const r of rows) {
    sites.add(r.siteId);
    if (r.type === "sentence" || !r.text) continue;
    const m = bySite.get(r.text) ?? new Map<string, number>();
    m.set(r.siteId, (m.get(r.siteId) ?? 0) + 1);
    bySite.set(r.text, m);
  }
  const cap = sites.size >= 3;
  return [...bySite]
    .map(([text, m]) => {
      const total = [...m.values()].reduce((a, b) => a + b, 0);
      if (!cap) return { text, count: total };
      const top = Math.max(...m.values());
      const rest = total - top;
      // top / (top' + rest) <= 0.4  →  top' <= rest * 2/3
      const capped = rest > 0 ? Math.min(top, Math.floor((rest * 2) / 3) || 1) : top;
      return { text, count: capped + rest };
    })
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
}
