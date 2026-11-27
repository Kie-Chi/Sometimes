import grain from "./grain";
import inkflow from "./inkflow";
import plain from "./plain";
import recipe from "./recipe";
import ripple from "./ripple";
import stars from "./stars";

export { type BackgroundDef, defineBackground } from "./define";
export { type RecipeElement, recipeElement } from "./recipe";

/**
 * Every background generator. To add one: define it in its own file here, add it to this list, and
 * add its drawing in @sometimes/backgrounds (the compiler lists any generator left undrawn).
 */
export const BACKGROUND_DEFS = [plain, inkflow, ripple, grain, stars, recipe] as const;
