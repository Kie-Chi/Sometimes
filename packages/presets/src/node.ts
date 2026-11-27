import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Preset, presetList } from "./index";

/** The presets shipped with the repository. */
export const PRESETS_DIR = resolve(import.meta.dirname, "../library");

/** Every *.json template in `dir`; a missing directory is an error, an empty one is not. */
export function loadPresets(dir: string = PRESETS_DIR): Preset[] {
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  return presetList(files.map((f) => [resolve(dir, f), JSON.parse(readFileSync(resolve(dir, f), "utf8"))]));
}
