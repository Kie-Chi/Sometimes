/// <reference path="./subset-font.d.ts" />
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { FONT_DEFS, FONTS, type FontId, fontFile } from "@sometimes/spec";
import subsetFont from "subset-font";

/**
 * Full font files (fetched with `pnpm fonts:fetch`, never committed). The stage page loads them from
 * here; every edition ships subsets cut from them.
 */
export const FONT_DIR = process.env.SOMETIMES_FONT_DIR ?? resolve(import.meta.dirname, "../../../fonts");

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** A downloaded file, accepted only if its sha256 matches the registry. */
export function verified(id: FontId, body: Uint8Array): Uint8Array {
  const got = sha256(body);
  if (got !== FONTS[id].source.sha256)
    throw new Error(`${id}: sha256 ${got} does not match the registry (${FONTS[id].source.sha256})`);
  return body;
}

/** Download every registered font that is missing or damaged in `dir`. Returns what was fetched. */
export async function fetchFonts(
  dir = FONT_DIR,
  get: (url: string) => Promise<Uint8Array> = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  },
  log: (s: string) => void = () => {},
): Promise<FontId[]> {
  mkdirSync(dir, { recursive: true });
  const fetched: FontId[] = [];
  for (const f of FONT_DEFS) {
    const file = resolve(dir, fontFile(f.id, "ttf"));
    if (existsSync(file) && sha256(readFileSync(file)) === f.source.sha256) continue;
    log(`${f.id} ← ${f.source.url}`);
    writeFileSync(file, verified(f.id, await get(f.source.url)));
    fetched.push(f.id);
  }
  return fetched;
}

/**
 * Cut an edition's font subsets (woff2, only the characters it draws) into `<out>/fonts/` and
 * return the spec's `fonts` map, relative to the spec.
 */
export async function writeSubsets(
  usage: Partial<Record<FontId, string>>,
  out: string,
  dir = FONT_DIR,
): Promise<Partial<Record<FontId, string>>> {
  const fonts: Partial<Record<FontId, string>> = {};
  for (const [id, chars] of Object.entries(usage) as [FontId, string][]) {
    const full = resolve(dir, fontFile(id, "ttf"));
    if (!chars || !existsSync(full)) continue;
    const sub = await subsetFont(readFileSync(full), chars, { targetFormat: "woff2" });
    mkdirSync(resolve(out, "fonts"), { recursive: true });
    const rel = `fonts/${fontFile(id, "woff2")}`;
    writeFileSync(resolve(out, rel), sub);
    fonts[id] = rel;
  }
  return fonts;
}
