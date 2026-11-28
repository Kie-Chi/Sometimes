import { lintLayers } from "@sometimes/brief";
import { fingerprint, fingerprintSimilarity, SIMILARITY_THRESHOLD } from "@sometimes/lint";
import { type EditorText, type Preset, presetsFor } from "@sometimes/presets";
import { createRandom } from "@sometimes/seed";
import { type CompositionInput, DEFAULT_ARRANGEMENT, type RecentEdition } from "@sometimes/spec";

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
/** The field arrangement a composition uses (default filled in), or undefined without a field. */
export function arrangementOf(doc: CompositionInput): string | undefined {
  const field = doc.layers.find((l) => l.type === "field");
  return field ? ((field.props as { arrangement?: string }).arrangement ?? DEFAULT_ARRANGEMENT) : undefined;
}

export function pickFallback(all: Preset[], recent: RecentEdition[], seed: string, text: EditorText) {
  const presets = presetsFor(all, text);
  const last = [...recent].sort((a, b) => b.date.localeCompare(a.date))[0]?.arrangement;
  const scored = presets.map((preset) => {
    const doc = preset.build(text);
    // The last edition's arrangement may not repeat (L21): count it as fully similar.
    return { preset, doc, similarity: arrangementOf(doc) === last ? 1 : maxSimilarity(doc, recent).value };
  });
  const fresh = scored.filter((s) => s.similarity <= SIMILARITY_THRESHOLD);
  if (fresh.length) return createRandom(seed).fork("fallback").pick(fresh);
  return scored.reduce((a, b) => (b.similarity < a.similarity ? b : a));
}
