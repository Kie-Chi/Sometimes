/**
 * Theme presets: the single place a preset theme is defined. The schema enum, theme resolution and
 * the names shown to the editor are all derived from this table.
 */
export interface ThemeDef {
  /** Name shown to the editor (brief, recent layouts). */
  label: string;
  paper: string;
  ink: string;
  accent: string;
  muted: string;
}

export const THEMES = {
  paper: { label: "宣纸", paper: "#f3efe6", ink: "#1b1b1b", accent: "#b8381f", muted: "#625c53" },
  kraft: { label: "牛皮", paper: "#e8dcc4", ink: "#2a2118", accent: "#a33a1b", muted: "#5f513e" },
  celadon: { label: "青瓷", paper: "#e2eae4", ink: "#1d2b26", accent: "#2a6457", muted: "#4d5c55" },
  night: { label: "夜", paper: "#1f252d", ink: "#ece6d8", accent: "#e0a33a", muted: "#9aa3ad" },
} as const satisfies Record<string, ThemeDef>;

export type ThemePresetName = keyof typeof THEMES;
export const THEME_PRESETS = Object.keys(THEMES) as [ThemePresetName, ...ThemePresetName[]];
