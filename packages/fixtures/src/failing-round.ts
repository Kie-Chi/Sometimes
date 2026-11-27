import { fromTemplate, type PresetTemplate } from "@sometimes/presets";
import template from "./failing-round.json" with { type: "json" };

/** A deliberately failing first round of a layout, used to demonstrate lint feedback. */
export const FAILING_ROUND = fromTemplate(template as PresetTemplate);
