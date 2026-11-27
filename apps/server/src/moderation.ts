import { readFileSync } from "node:fs";
import { Mint } from "mint-filter";

export type Verdict = "pass" | "reject" | "suspect";

/** Cloud text moderation (S1); "suspect" counts as rejected (FR-SB-4). */
export type TextModerator = (text: string) => Promise<Verdict>;
/** Cloud image moderation of one rasterized handwriting cell (S2). */
export type CellModerator = (png: Uint8Array) => Promise<Verdict>;
/** Single-character handwriting OCR of one cell. */
export type CellOcr = (png: Uint8Array) => Promise<{ char: string | null; confidence: number }>;

export interface Moderation {
  /** Local first-pass word filter; true when the text must be refused at intake (422). */
  blocked(text: string): boolean;
  text: TextModerator;
  image: CellModerator;
  ocr: CellOcr;
  /** OCR labels below this confidence become nameless ink (BR-5). */
  minConfidence: number;
}

/** Local filter over a word list (one entry per line); an empty list blocks nothing. */
export function localFilter(words: readonly string[]) {
  const list = words.map((w) => w.trim()).filter(Boolean);
  if (!list.length) return () => false;
  const mint = new Mint(list);
  return (text: string) => !mint.verify(text);
}

export function readWordList(file: string | undefined): string[] {
  return file ? readFileSync(file, "utf8").split("\n") : [];
}

/**
 * Stand-ins until the cloud vendor is chosen (Q6): cloud review allows everything and OCR recognizes
 * nothing, so handwriting appears as nameless ink and does not count toward word frequency.
 */
export function defaultModeration(words: readonly string[] = []): Moderation {
  return {
    blocked: localFilter(words),
    text: async () => "pass",
    image: async () => "pass",
    ocr: async () => ({ char: null, confidence: 0 }),
    minConfidence: 0.8,
  };
}
