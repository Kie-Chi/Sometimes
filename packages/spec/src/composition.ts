import { z } from "zod";
import { compBackground } from "./background";
import { compLayer } from "./components";
import { themeInput } from "./theme";
import { LIMITS } from "./tokens";

/** The document the composer passes to try_layout(). Hard limits live in lint so issues can be reported. */
export const composition = z.object({
  theme: themeInput,
  background: compBackground,
  layers: z
    .array(compLayer)
    .min(1)
    .max(LIMITS.specLayers * 2),
});
export type Composition = z.infer<typeof composition>;
export type CompositionInput = z.input<typeof composition>;
