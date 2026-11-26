import type { Theme, ThemeInput, ThemePresetName } from "@sometimes/spec";
import { MIN_CONTRAST } from "@sometimes/spec";
import { converter, formatHex, type Oklch, wcagContrast } from "culori";

const toOklch = converter("oklch");

export const THEME_PRESETS: Record<ThemePresetName, Omit<Theme, "preset">> = {
  paper: { paper: "#f3efe6", ink: "#1b1b1b", accent: "#b8381f", muted: "#625c53" },
  kraft: { paper: "#e8dcc4", ink: "#2a2118", accent: "#a33a1b", muted: "#5f513e" },
  celadon: { paper: "#e2eae4", ink: "#1d2b26", accent: "#2a6457", muted: "#4d5c55" },
  night: { paper: "#1f252d", ink: "#ece6d8", accent: "#e0a33a", muted: "#9aa3ad" },
};

export const contrast = (a: string, b: string): number => wcagContrast(a, b);

const hex = (c: Oklch) => formatHex({ ...c, mode: "oklch" });

/** Move a color's lightness away from the paper until it reaches the target contrast. */
function ensureContrast(color: string, paper: string, target = MIN_CONTRAST): string | null {
  const c = toOklch(color)!;
  const dark = toOklch(paper)!.l < 0.55;
  for (let l = c.l; l >= 0 && l <= 1; l += dark ? 0.02 : -0.02) {
    const out = hex({ ...c, l });
    if (contrast(out, paper) >= target) return out;
  }
  return null;
}

function nearestPreset(paper: string): ThemePresetName {
  const p = toOklch(paper)!;
  let best: ThemePresetName = "paper";
  let bestD = Number.POSITIVE_INFINITY;
  for (const [name, t] of Object.entries(THEME_PRESETS) as [ThemePresetName, Theme][]) {
    const q = toOklch(t.paper)!;
    const dh = ((((p.h ?? 0) - (q.h ?? 0) + 540) % 360) - 180) / 360;
    const d = (p.l - q.l) ** 2 * 4 + (p.c - q.c) ** 2 * 10 + dh ** 2 * 0.2;
    if (d < bestD) [best, bestD] = [name, d];
  }
  return best;
}

/**
 * Resolve a composition's theme input into the 4 colors written to the Page Spec.
 * Derived themes keep the base as paper and derive ink, muted and accent in OKLCH; every text color
 * is pushed to at least 4.5:1 against the paper, else the nearest preset is used.
 */
export function resolveTheme(input: ThemeInput): Theme {
  if ("preset" in input) {
    const t = THEME_PRESETS[input.preset];
    const accent = input.accent ? (ensureContrast(input.accent, t.paper) ?? t.accent) : t.accent;
    return { preset: input.preset, ...t, accent };
  }
  const base = toOklch(input.base)!;
  const dark = base.l < 0.55;
  const h = base.h ?? 0;
  const paper = hex({ ...base, mode: "oklch" });
  const ink = ensureContrast(
    hex({ mode: "oklch", l: dark ? 0.93 : 0.2, c: Math.min(base.c, 0.02), h }),
    paper,
  );
  const muted = ensureContrast(hex({ mode: "oklch", l: dark ? 0.74 : 0.46, c: 0.03, h }), paper);
  const accentSeed = input.accent ?? hex({ mode: "oklch", l: dark ? 0.78 : 0.5, c: 0.15, h: dark ? 75 : 32 });
  const accent = ensureContrast(accentSeed, paper);
  if (!ink || !muted || !accent || contrast(ink, paper) < 7) {
    const name = nearestPreset(paper);
    return { preset: name, ...THEME_PRESETS[name] };
  }
  return { paper, ink, accent, muted };
}
