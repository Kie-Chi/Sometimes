import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Preset, presetList } from "./index";
import { type LayoutSkill, parseEditor, parseSkill } from "./skill";

/** The layout skill shipped with the repository. */
export const SKILL_DIR = resolve(import.meta.dirname, "../../../skills/layout-editor");

/** Every *.json template in `dir`; a missing directory is an error, an empty one is not. */
export function loadPresets(dir: string): Preset[] {
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  return presetList(files.map((f) => [resolve(dir, f), JSON.parse(readFileSync(resolve(dir, f), "utf8"))]));
}

/**
 * A layout skill directory: SKILL.md (style guide), editor.json (fallback editor lines) and
 * presets/*.json (example layouts).
 */
export function loadSkill(dir: string = SKILL_DIR): LayoutSkill {
  const file = resolve(dir, "SKILL.md");
  const editor = resolve(dir, "editor.json");
  return {
    ...parseSkill(readFileSync(file, "utf8"), file),
    editor: parseEditor(JSON.parse(readFileSync(editor, "utf8")), editor),
    presets: loadPresets(resolve(dir, "presets")),
  };
}
