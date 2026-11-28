import {
  DATE_LEAD,
  DATE_MIN_AREA,
  DATE_MIN_FIGURE,
  HERO,
  MAX_OCCUPANCY,
  MIN_EMPTY_BLOCK,
  RECENT_EDITIONS,
  SIMILARITY_THRESHOLD,
  SKELETON,
} from "@sometimes/lint";
import {
  CANVAS,
  GRID,
  INK_THRESHOLD,
  LIMITS,
  MAX_TEXT_ROTATION,
  MIN_CONTRAST,
  MIN_FONT_SIZE,
  SAFE_MARGIN,
} from "@sometimes/spec";
import type { EditorText, Preset } from "./index";

/** A layout skill: the editor's style guide and its example layouts (skills/<name>/). */
export interface LayoutSkill {
  name: string;
  description: string;
  /** SKILL.md body with every {PLACEHOLDER} filled. */
  guide: string;
  /** Editor lines a preset uses when no model writes them (editor.json). */
  editor: Omit<EditorText, "question">;
  presets: Preset[];
}

/** Check editor.json; `source` names it in errors. */
export function parseEditor(raw: unknown, source: string): LayoutSkill["editor"] {
  const e = raw as Partial<LayoutSkill["editor"]>;
  for (const k of ["yi", "ji", "rareNote"] as const)
    if (typeof e?.[k] !== "string" || !e[k]) throw new Error(`${source}: missing "${k}"`);
  return { yi: e.yi!, ji: e.ji!, rareNote: e.rareNote! };
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Values a skill may cite as {NAME}: the lint and spec constants they stand for, so a guide never
 * repeats a threshold by hand.
 */
export const GUIDE_VALUES: Record<string, string> = {
  MAX_OCCUPANCY: pct(MAX_OCCUPANCY),
  MIN_EMPTY_BLOCK: pct(MIN_EMPTY_BLOCK),
  "HERO.headlineFs": String(HERO.headlineFs),
  "HERO.inkSide": String(HERO.inkSide),
  "HERO.fieldShare": pct(HERO.fieldShare),
  "HERO.fieldTop": String(HERO.fieldTop),
  DATE_MIN_FIGURE: String(DATE_MIN_FIGURE),
  DATE_LEAD: String(DATE_LEAD),
  DATE_MIN_AREA: `${Math.round(DATE_MIN_AREA * 100)}%`,
  RECENT_EDITIONS: String(RECENT_EDITIONS),
  SIMILARITY_THRESHOLD: String(SIMILARITY_THRESHOLD),
  SAFE_MARGIN: String(SAFE_MARGIN),
  MIN_FONT_SIZE: String(MIN_FONT_SIZE),
  MAX_TEXT_ROTATION: String(MAX_TEXT_ROTATION),
  MIN_CONTRAST: String(MIN_CONTRAST),
  "CANVAS.w": String(CANVAS.w),
  "CANVAS.h": String(CANVAS.h),
  "GRID.cell": String(GRID.cell),
  "LIMITS.layers": String(LIMITS.layers),
  INK_THRESHOLD: String(INK_THRESHOLD),
  ...Object.fromEntries(
    Object.entries(SKELETON).map(([k, v]) => [`SKELETON.${k}`, v < 1 ? pct(v) : String(v)]),
  ),
};

const PLACEHOLDER = /\{([A-Z][A-Za-z_]*(?:\.[A-Za-z_]+)?)\}/g;

/** Fill {NAME} placeholders; an unknown name is an error naming `source`. */
export function fillGuide(text: string, source: string): string {
  return text.replace(PLACEHOLDER, (_, k: string) => {
    const v = GUIDE_VALUES[k];
    if (v === undefined) throw new Error(`${source}: unknown placeholder {${k}}`);
    return v;
  });
}

/** Split SKILL.md into its frontmatter (name, description) and filled body. */
export function parseSkill(md: string, source: string): Omit<LayoutSkill, "presets" | "editor"> {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(md.replace(/\r\n/g, "\n"));
  if (!m) throw new Error(`${source}: missing frontmatter`);
  const meta = new Map(
    m[1]!.split("\n").flatMap((l) => {
      const i = l.indexOf(":");
      return i > 0 ? [[l.slice(0, i).trim(), l.slice(i + 1).trim()] as const] : [];
    }),
  );
  const field = (k: string) => {
    const v = meta.get(k);
    if (!v) throw new Error(`${source}: frontmatter needs "${k}"`);
    return v;
  };
  return {
    name: field("name"),
    description: fillGuide(field("description"), source),
    guide: fillGuide(m[2]!.trim(), source),
  };
}
