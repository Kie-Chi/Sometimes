/** Logical canvas size of a page (portrait poster). */
export const CANVAS = { w: 900, h: 1500 } as const;

/** Layout grid helper: 30 x 50 cells of 30 px. */
export const GRID = { cols: 30, rows: 50, cell: 30 } as const;

/** Minimum distance between any layer and the canvas edge (L2). */
export const SAFE_MARGIN = 24;

/** Minimum readable font size in logical px (L4). */
export const MIN_FONT_SIZE = 20;

/** Maximum rotation for text layers in degrees (L4). */
export const MAX_TEXT_ROTATION = 8;

/** Minimum WCAG contrast ratio for text (L5). */
export const MIN_CONTRAST = 4.5;

export const LIMITS = {
  /** Layers a new composition may use (L6); keeps pages sparse. */
  layers: 9,
  /** Layers a stored page spec may hold (older editions used up to 16). */
  specLayers: 16,
  fields: 3,
  customs: 2,
  customBytes: 16 * 1024,
  headlinePieces: 4,
  headlineChars: 40,
  questionChars: 24,
  noteChars: 16,
  editorNotes: 3,
  composeRounds: 4,
  previews: 3,
} as const;

export const SIZE_TOKENS = { xs: 20, s: 28, m: 40, l: 64, xl: 120, giant: 320 } as const;
export type SizeToken = keyof typeof SIZE_TOKENS;

export const COLOR_ROLES = ["paper", "ink", "accent", "muted"] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

export const FONT_FAMILIES = ["serif", "kai", "sans"] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

export const THEME_PRESETS = ["paper", "kraft", "celadon", "night"] as const;
export type ThemePresetName = (typeof THEME_PRESETS)[number];

/** Component types that every page must contain (L1); `headline` is required when sentences exist. */
export const REQUIRED_TYPES = ["mark", "date", "field", "question"] as const;

/** Component types whose content is readable text (L3/L4/L5 apply). */
export const TEXT_TYPES = [
  "mark",
  "date",
  "almanac",
  "headline",
  "text",
  "stat",
  "question",
  "ink",
  "hours",
] as const;
