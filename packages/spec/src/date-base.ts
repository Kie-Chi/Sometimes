import type { DateStyleId } from "./date-styles";

// Kept apart from date-styles.ts (zod) so the reader bundle can draw dates without the schemas.

export const DEFAULT_DATE_STYLE: DateStyleId = "numeral@1";

/** Font weights of the `weight` param. */
export const DATE_WEIGHTS = { light: 300, regular: 400, bold: 800 } as const;
