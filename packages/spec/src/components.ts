import { z } from "zod";
import {
  colorRole,
  commonStyle,
  compBox,
  compSize,
  fixedSize,
  layerId,
  pxBox,
  singleChar,
  text,
} from "./common";
import { DEFAULT_DATE_STYLE } from "./date-base";
import { DATE_STYLE_IDS, DATE_STYLES } from "./date-styles";
import { fieldProps } from "./field";
import { LIMITS } from "./tokens";

const dir = z.enum(["h", "v"]);

/** Component-specific props (without the shared style props). */
export const componentProps = {
  mark: z.object({ style: z.enum(["rule", "corner"]).optional() }),
  date: z.object({
    /** A registered date style (DATE_STYLES); default numeral@1. */
    style: z.enum(DATE_STYLE_IDS).optional(),
    /** Style-specific options, checked against the style's params. */
    params: z.record(z.string(), z.unknown()).optional(),
    /** Figure on the left (start) or right (end) of its box. */
    align: z.enum(["start", "end"]).optional(),
    /** Print the lunar date with the month and weekday. */
    lunar: z.boolean().optional(),
  }),
  almanac: z.object({
    direction: dir.optional(),
    fields: z
      .array(z.enum(["lunar", "ganzhi", "jieqi"]))
      .min(1)
      .optional(),
  }),
  headline: z.object({
    layout: z.enum(["stack", "flow"]).optional(),
    direction: dir.optional(),
    /** count: "集自 N 位读者" (N pieces); hours: today's contributors and a strip of 24 hourly bars. */
    credit: z.enum(["count", "hours", "none"]).optional(),
  }),
  field: fieldProps,
  ink: z.object({
    char: singleChar,
    layout: z.enum(["overlay", "grid"]).optional(),
    caption: z.boolean().optional(),
  }),
  text: z.object({
    role: z.enum(["yi", "ji", "note", "label"]),
    text: text(LIMITS.noteChars),
    direction: dir.optional(),
  }),
  shape: z.object({
    kind: z.enum(["circle", "rect", "arc", "dots"]),
    stroke: colorRole.optional(),
    fill: colorRole.optional(),
    width: z.number().min(0.5).max(40).optional(),
    gap: z.number().min(4).max(200).optional(),
  }),
  custom: z.object({}),
  question: z.object({
    text: text(LIMITS.questionChars),
    /** foot (default): one quiet line, no label; vertical: a labelled column. */
    style: z.enum(["foot", "vertical"]).optional(),
  }),
} as const;

export type ComponentType = keyof typeof componentProps;
export const COMPONENT_TYPES = Object.keys(componentProps) as ComponentType[];

/** Human-readable purpose of each component, shown to the composer via list_components(). */
export const COMPONENT_PURPOSE: Record<ComponentType, string> = {
  mark: "Masthead mark of the publication",
  date: "Edition date, the page's lead: drawn in one of the registered date styles (style + params; see dateStyles)",
  almanac: "Lunar date, year and solar term on its first day; optional, most days leave it out",
  headline: "Collected headline: verbatim pieces from different contributors",
  field:
    "Fragment field: the top words as text and one dot per contributor, laid out by one of the registered arrangements (arrangement + params; see arrangements)",
  ink: "Overlay of every handwritten copy of one character",
  text: "Short editor line (yi / ji / note / label), at most 16 characters",
  shape: "Circle, rect, arc or dot grid in theme colors",
  custom: "Decorative graphic drawn by the editor (restricted SVG, no text), rasterized server-side",
  question: "Tomorrow's question, at most 24 characters; style foot keeps it to one quiet line",
};

/** Cross-field checks of component props (kept out of componentProps so their shapes extend). */
const PROP_CHECKS: Partial<
  Record<ComponentType, (p: Record<string, unknown>, ctx: z.RefinementCtx) => void>
> = {
  // A date's params must fit its style.
  date(p, ctx) {
    const id = (p.style as keyof typeof DATE_STYLES | undefined) ?? DEFAULT_DATE_STYLE;
    const r = DATE_STYLES[id].params.strict().safeParse(p.params ?? {});
    if (!r.success)
      for (const i of r.error.issues)
        ctx.addIssue({ code: "custom", path: ["params", ...i.path], message: i.message });
  },
};

type Mode = "composition" | "spec";

function layerSchemas<M extends Mode>(mode: M) {
  const size = mode === "composition" ? compSize : fixedSize;
  const box = mode === "composition" ? compBox : pxBox;
  const base = { id: layerId, box };
  const style = z.object({ ...commonStyle, size: size.optional() });
  const props = <T extends Exclude<ComponentType, "field" | "custom">>(type: T) => {
    const s = style.extend(componentProps[type].shape);
    const check = PROP_CHECKS[type];
    return check ? s.superRefine(check as never) : s;
  };
  const make = <T extends Exclude<ComponentType, "field" | "custom">>(type: T) =>
    z.object({ ...base, type: z.literal(type), props: props(type) });
  const propsOptional = <T extends "mark" | "date" | "almanac" | "headline">(type: T) =>
    z.object({ ...base, type: z.literal(type), props: props(type).default({} as never) });
  const field = z.object({
    ...base,
    type: z.literal("field"),
    props: z.intersection(style.omit({ font: true }), fieldProps),
    ...(mode === "spec" ? { data: z.string().min(1) } : {}),
  });
  const custom = z.object({
    ...base,
    type: z.literal("custom"),
    props: style.default({}),
    ...(mode === "spec"
      ? { src: z.string().min(1) }
      : {
          svg: z
            .string()
            .min(1)
            .max(16 * 1024),
        }),
  });
  return z.discriminatedUnion("type", [
    propsOptional("mark"),
    propsOptional("date"),
    propsOptional("almanac"),
    propsOptional("headline"),
    field,
    make("ink"),
    make("text"),
    make("shape"),
    custom,
    make("question"),
  ]);
}

/** A layer as submitted by the composer (`size: "fit"`, grid boxes and custom SVG allowed). */
export const compLayer = layerSchemas("composition");
/** A layer in a published Page Spec (pixel boxes, fixed sizes, custom as image URL). */
export const specLayer = layerSchemas("spec");
export type CompLayer = z.infer<typeof compLayer>;
export type SpecLayer = z.infer<typeof specLayer>;
