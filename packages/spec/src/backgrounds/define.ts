import type { z } from "zod";
import type { ThemePresetName } from "../themes";

/**
 * A background generator's public definition: the only place its name, purpose and parameters are
 * declared. Drawing lives in @sometimes/backgrounds under the same id.
 */
export interface BackgroundDef<Id extends string = string, P extends z.ZodType = z.ZodType> {
  /** Versioned id, e.g. "inkflow@1". A published version never changes how it draws. */
  id: Id;
  /** Name shown to the editor in recent layouts. */
  label: string;
  /** What it looks like and when to use it, shown to the editor in list_components. */
  purpose: string;
  params: P;
  /**
   * Set once an edition using it is published: its drawing is then locked by the golden test and a
   * change must be added as a new version. Unpublished ids may still change (re-record the golden).
   */
  frozen?: boolean;
  /** A typical use: drawn in the catalog and pinned by the drawing golden test. */
  example: { theme: ThemePresetName; params: z.input<P> };
}

export const defineBackground = <Id extends string, P extends z.ZodType>(d: BackgroundDef<Id, P>) => d;
