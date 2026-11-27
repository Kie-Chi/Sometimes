import type { GeneratorName } from "@sometimes/spec";
import grain from "./grain";
import inkflow from "./inkflow";
import plain from "./plain";
import recipe from "./recipe";
import ripple from "./ripple";
import stars from "./stars";

/** Drawing of every generator declared in @sometimes/spec's BACKGROUND_DEFS. */
export const DRAWERS = [plain, inkflow, ripple, grain, stars, recipe] as const;

// A generator declared in spec but not drawn here fails to compile, naming the missing id.
type Missing = Exclude<GeneratorName, (typeof DRAWERS)[number]["id"]>;
const allDrawn: [Missing] extends [never] ? true : Missing = true;
void allDrawn;
