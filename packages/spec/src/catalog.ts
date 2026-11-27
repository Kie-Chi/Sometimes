import { z } from "zod";
import { ARRANGEMENT_DEFS } from "./arrangements";
import { BACKGROUND_DEFS } from "./background";
import { commonStyle, compSize } from "./common";
import { COMPONENT_PURPOSE, COMPONENT_TYPES, componentProps } from "./components";
import { DATE_STYLE_DEFS } from "./date-styles";
import { FONT_DEFS } from "./fonts";
import { themeInput } from "./theme";
import { THEME_PRESETS } from "./themes";
import { CANVAS, COLOR_ROLES, GRID, LIMITS, REQUIRED_TYPES, SAFE_MARGIN, SIZE_TOKENS } from "./tokens";

const toJson = (s: z.ZodType) => z.toJSONSchema(s, { io: "input", unrepresentable: "any" });

/** Payload of the composer tool `list_components()`, derived from the schemas so it never drifts. */
export function listComponents() {
  return {
    canvas: CANVAS,
    grid: GRID,
    safeMargin: SAFE_MARGIN,
    limits: LIMITS,
    tokens: { size: SIZE_TOKENS, color: COLOR_ROLES },
    fonts: Object.fromEntries(
      FONT_DEFS.map((f) => [
        f.id,
        { label: f.label, purpose: f.purpose, roles: f.roles, weights: f.weights },
      ]),
    ),
    commonStyle: toJson(z.object({ ...commonStyle, size: compSize.optional() })),
    themes: { presets: THEME_PRESETS, input: toJson(themeInput) },
    backgrounds: Object.fromEntries(
      BACKGROUND_DEFS.map((d) => [d.id, { purpose: d.purpose, params: toJson(d.params) }]),
    ),
    dateStyles: Object.fromEntries(
      DATE_STYLE_DEFS.map((d) => [d.id, { label: d.label, purpose: d.purpose, params: toJson(d.params) }]),
    ),
    arrangements: Object.fromEntries(
      ARRANGEMENT_DEFS.map((d) => [
        d.id,
        { label: d.label, purpose: d.purpose, shape: d.shape, params: toJson(d.params) },
      ]),
    ),
    required: REQUIRED_TYPES,
    components: COMPONENT_TYPES.map((type) => ({
      type,
      purpose: COMPONENT_PURPOSE[type],
      props: toJson(componentProps[type]),
    })),
  };
}
