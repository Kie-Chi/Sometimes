import { lintLayers } from "@sometimes/brief";
import { fingerprint, fingerprintSimilarity, SIMILARITY_THRESHOLD } from "@sometimes/lint";
import type { EditorText, Preset } from "@sometimes/presets";
import { createRandom } from "@sometimes/seed";
import type { CompositionInput, RecentEdition } from "@sometimes/spec";

/** Highest layout similarity of a composition to any recent edition. */
export function maxSimilarity(doc: CompositionInput, recent: RecentEdition[]): { value: number; to: string } {
  const fp = fingerprint(lintLayers(doc));
  let best = { value: 0, to: "" };
  for (const r of recent) {
    const v = fingerprintSimilarity(fp, r.fingerprint);
    if (v > best.value) best = { value: v, to: r.date };
  }
  return best;
}

/**
 * Fallback layout (02 §5.2): a preset unlike every recent edition, chosen by seed; if all are
 * too similar, the least similar one.
 */
export function pickFallback(presets: Preset[], recent: RecentEdition[], seed: string, text: EditorText) {
  const scored = presets.map((preset) => {
    const doc = preset.build(text);
    return { preset, doc, similarity: maxSimilarity(doc, recent).value };
  });
  const fresh = scored.filter((s) => s.similarity <= SIMILARITY_THRESHOLD);
  if (fresh.length) return createRandom(seed).fork("fallback").pick(fresh);
  return scored.reduce((a, b) => (b.similarity < a.similarity ? b : a));
}
