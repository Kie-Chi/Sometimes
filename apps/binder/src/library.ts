import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describeComposition } from "@sometimes/brief";
import { fromTemplate, PRESETS, type Preset, type PresetTemplate, templateFrom } from "@sometimes/presets";
import { type CompositionInput, composition } from "@sometimes/spec";
import { EDITIONS } from "./bind";

/** Promoted presets live next to the built-in ones, as JSON. */
export const LIBRARY = resolve(import.meta.dirname, "../../../packages/presets/library");

export function loadLibrary(dir = LIBRARY): Preset[] {
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  return files
    .sort()
    .map((f) => fromTemplate(JSON.parse(readFileSync(resolve(dir, f), "utf8")) as PresetTemplate));
}

/** Built-in presets plus the promoted library: the fallback pool and the composer's examples. */
export const allPresets = (dir = LIBRARY) => [...PRESETS, ...loadLibrary(dir)];

/** pnpm preset:promote <date>: save an edition's layout, without the day's text, as a preset. */
export function promote(date: string, opts: { editions?: string; library?: string } = {}): PresetTemplate {
  const { editions = EDITIONS, library = LIBRARY } = opts;
  const { doc } = JSON.parse(readFileSync(resolve(editions, date, "composition.json"), "utf8")) as {
    doc: CompositionInput;
  };
  const t = templateFrom(doc, {
    id: `ed-${date}`,
    name: `${date} 期`,
    note: describeComposition(doc),
    from: date,
  });
  composition.parse(fromTemplate(t).build({ question: "问", yi: "宜", ji: "忌", rareNote: "注" }));
  mkdirSync(library, { recursive: true });
  writeFileSync(resolve(library, `${t.id}.json`), `${JSON.stringify(t, null, 2)}\n`);
  return t;
}
