import { z } from "zod";
import { hexColor } from "./common";
import { THEME_PRESETS } from "./themes";

export const themePreset = z.enum(THEME_PRESETS);

/** What a composition may ask for: a preset (optionally re-accented) or 1–2 base colors to derive from. */
export const themeInput = z.union([
  z.object({ preset: themePreset, accent: hexColor.optional() }).strict(),
  z.object({ base: hexColor, accent: hexColor.optional() }).strict(),
]);
export type ThemeInput = z.infer<typeof themeInput>;

/** Resolved palette written into the Page Spec; clients never derive colors. */
export const theme = z.object({
  preset: themePreset.optional(),
  paper: hexColor,
  ink: hexColor,
  accent: hexColor,
  muted: hexColor,
  fonts: z.object({ serif: z.string(), kai: z.string() }).partial().optional(),
});
export type Theme = z.infer<typeof theme>;
