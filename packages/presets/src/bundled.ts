/// <reference path="./glob.d.ts" />
import { presetList } from "./index";

/** The repository's presets bundled at build time (Vite / Vitest), for the browser. */
export const PRESETS = presetList(
  Object.entries(import.meta.glob("../library/*.json", { eager: true, import: "default" })),
);
