/// <reference path="./glob.d.ts" />
import { presetList } from "./index";
import { type LayoutSkill, parseEditor, parseSkill } from "./skill";

const [[file, md]] = Object.entries(
  import.meta.glob("../../../skills/layout-editor/SKILL.md", {
    eager: true,
    import: "default",
    query: "?raw",
  }),
) as [[string, string]];

/** The repository's layout skill bundled at build time (Vite / Vitest), for the browser and tests. */
const [[editorFile, editor]] = Object.entries(
  import.meta.glob("../../../skills/layout-editor/editor.json", { eager: true, import: "default" }),
) as [[string, unknown]];

export const SKILL: LayoutSkill = {
  ...parseSkill(md, file),
  editor: parseEditor(editor, editorFile),
  presets: presetList(
    Object.entries(
      import.meta.glob("../../../skills/layout-editor/presets/*.json", { eager: true, import: "default" }),
    ),
  ),
};

export const PRESETS = SKILL.presets;
