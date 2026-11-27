import { rasterize } from "@sometimes/sanitize";
import { decode, glyphPath } from "@sometimes/strokes";
import { eq } from "drizzle-orm";
import type { Db } from "./db";
import { type Cell, fragments } from "./db/schema";
import type { Moderation } from "./moderation";

/** Rasterize one handwriting cell (black ink on white) for OCR and image review. */
export function cellPng(strokes: number[][], size = 256): Uint8Array {
  const d = glyphPath(decode(strokes));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"><rect width="256" height="256" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  return rasterize(svg, size).png;
}

/**
 * Review one fragment (FR-SB-4, S1/S2): "suspect" counts as rejected. Handwriting is reviewed cell by
 * cell; recognized characters become the fragment text and count toward word frequency (BR-4).
 */
export async function moderateFragment(db: Db, moderation: Moderation, id: string) {
  const f = await db.query.fragments.findFirst({ where: eq(fragments.id, id) });
  if (!f || f.deletedAt || f.moderation !== "pending") return f?.moderation ?? null;
  let text = f.text;
  let cells: Cell[] | null = f.cells;
  let pass = true;
  if (f.type === "handwriting" && cells) {
    const reviewed: Cell[] = [];
    for (const c of cells) {
      const png = cellPng(c.strokes);
      if ((await moderation.image(png)) !== "pass") pass = false;
      const o = await moderation.ocr(png);
      const known = o.char && o.confidence >= moderation.minConfidence ? o.char : null;
      reviewed.push({ ...c, ocrChar: known, confidence: o.confidence });
    }
    cells = reviewed;
    text = reviewed.map((c) => c.ocrChar ?? "").join("");
  }
  if (pass && text) pass = !moderation.blocked(text) && (await moderation.text(text)) === "pass";
  const state = pass ? "pass" : "reject";
  await db.update(fragments).set({ moderation: state, text, cells }).where(eq(fragments.id, id));
  return state;
}
