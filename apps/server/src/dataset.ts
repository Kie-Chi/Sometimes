import { almanac, dateLabels, editionNo, toLocalIso } from "@sometimes/almanac";
import { type Dataset, type Fragment, INK_THRESHOLD, type WordAgg } from "@sometimes/fixtures";
import { createRandom } from "@sometimes/seed";
import type { fragments } from "./db/schema";
import { wordCounts } from "./tally";

type Row = typeof fragments.$inferSelect;

/** Source id of one handwriting cell; "find it" maps it back to the fragment (`id~2` → `id`). */
export const cellSrc = (id: string, i: number) => (i ? `${id}~${i}` : id);
export const fragmentOf = (src: string) => src.split("~")[0]!;

/**
 * Binding input from the reviewed fragments of one edition (02 §5 steps 1–3): words with BR-4/BR-7
 * frequency, handwriting cells as glyphs (unrecognized cells stay nameless ink, BR-5), overlays for
 * characters written at least INK_THRESHOLD times, plus stats and hourly distribution.
 */
export function datasetFrom(
  date: string,
  seed: string,
  rows: readonly Row[],
  editor: Dataset["editor"],
): Dataset {
  const frags: Fragment[] = [];
  for (const r of rows) {
    const base = { contributor: r.deviceId, site: r.siteId, at: toLocalIso(r.receivedAt) };
    if (r.type === "handwriting")
      (r.cells ?? []).forEach((c, i) =>
        frags.push({
          ...base,
          id: cellSrc(r.id, i),
          type: "glyph",
          strokes: c.strokes,
          ...(c.ocrChar ? { char: c.ocrChar } : {}),
        }),
      );
    else frags.push({ ...base, id: r.id, type: r.type, text: r.text });
  }
  const byChar = new Map<string, Fragment[]>();
  for (const f of frags)
    if (f.type === "glyph" && f.char) byChar.set(f.char, [...(byChar.get(f.char) ?? []), f]);
  const inkChars = new Set([...byChar].filter(([, fs]) => fs.length >= INK_THRESHOLD).map(([c]) => c));
  const capped = new Map(
    wordCounts(
      frags.map((f) => ({
        type: f.type === "sentence" ? "sentence" : "word",
        text: f.text ?? f.char ?? "",
        siteId: f.site,
      })),
    ).map((w) => [w.text, w.count]),
  );
  const words = new Map<string, WordAgg>();
  for (const f of frags) {
    const text = f.type === "word" ? f.text! : f.type === "glyph" ? f.char : undefined;
    if (!text) continue;
    const w = words.get(text) ?? { text, count: 0, srcs: [], contributors: [] };
    w.srcs.push(f.id);
    if (!w.contributors.includes(f.contributor)) w.contributors.push(f.contributor);
    w.count = capped.get(text) ?? w.srcs.length;
    words.set(text, w);
  }
  for (const w of words.values()) {
    if (inkChars.has(w.text)) w.ink = byChar.get(w.text)!.length;
    if (w.contributors.length === 1 && w.srcs.length === 1) w.rare = true;
  }
  const hours = Array.from({ length: 24 }, () => 0);
  for (const f of frags) hours[Number(f.at.slice(11, 13))]!++;
  const rare = createRandom(seed)
    .fork("rare")
    .shuffle([...words.values()].filter((w) => w.rare))[0];
  return {
    date,
    seed,
    fragments: frags,
    field: {
      words: [...words.values()],
      glyphs: frags
        .filter((f) => f.type === "glyph" && !(f.char && inkChars.has(f.char)))
        .map((f) => ({ src: f.id, contributor: f.contributor, strokes: f.strokes! })),
      sentences: frags
        .filter((f) => f.type === "sentence")
        .map((f) => ({ src: f.id, contributor: f.contributor, text: f.text! })),
    },
    inks: [...inkChars].map((char) => {
      const items = byChar.get(char)!.map((f) => f.strokes!);
      return { char, count: items.length, items };
    }),
    headline: [],
    stats: {
      fragments: rows.length,
      contributors: new Set(rows.map((r) => r.deviceId)).size,
      sites: new Set(rows.map((r) => r.siteId)).size,
      glyphs: frags.filter((f) => f.type === "glyph").length,
    },
    hours,
    editor: {
      ...editor,
      rareNote: rare ? `冷词「${[...rare.text].slice(0, 8).join("")}」仅一人写下` : editor.rareNote,
    },
    almanac: almanac(date),
    labels: dateLabels(date),
    no: editionNo(date),
  };
}
