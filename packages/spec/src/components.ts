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
import { fieldProps } from "./field";
import { LIMITS } from "./tokens";

const dir = z.enum(["h", "v"]);

/** Component-specific props (without the shared style props). */
export const componentProps = {
  mark: z.object({ style: z.enum(["rule", "corner", "seal", "spine"]).optional() }),
  date: z.object({
    style: z.enum(["giant", "stack", "vertical", "ring"]).optional(),
    numerals: z.enum(["arabic", "cn"]).optional(),
    /** Figure on the left (start) or right (end) of its box. */
    align: z.enum(["start", "end"]).optional(),
    /** Print the lunar date under the month and weekday. */
    lunar: z.boolean().optional(),
  }),
  almanac: z.object({
    direction: dir.optional(),
    style: z.enum(["plain", "boxed"]).optional(),
    fields: z
      .array(z.enum(["lunar", "ganzhi", "jieqi", "sun"]))
      .min(1)
      .optional(),
  }),
  headline: z.object({
    layout: z.enum(["stack", "flow", "scatter"]).optional(),
    direction: dir.optional(),
    credit: z.enum(["count", "dots", "none"]).optional(),
    emphasis: z.enum(["none", "first", "last"]).optional(),
  }),
  field: fieldProps,
  ink: z.object({
    char: singleChar,
    layout: z.enum(["overlay", "fan", "grid"]).optional(),
    caption: z.boolean().optional(),
  }),
  text: z.object({
    role: z.enum(["yi", "ji", "note", "label"]),
    text: text(LIMITS.noteChars),
    badge: z.enum(["circle", "square", "none"]).optional(),
    direction: dir.optional(),
  }),
  stat: z.object({
    which: z.enum(["fragments", "contributors", "sites", "glyphs"]),
    style: z.enum(["number", "tally"]).optional(),
    label: text(LIMITS.noteChars).optional(),
  }),
  hours: z.object({ style: z.enum(["bars", "ring", "line"]).optional() }),
  shape: z.object({
    kind: z.enum(["line", "circle", "rect", "arc", "dots"]),
    stroke: colorRole.optional(),
    fill: colorRole.optional(),
    width: z.number().min(0.5).max(40).optional(),
    dash: z.array(z.number().positive()).max(4).optional(),
    gap: z.number().min(4).max(200).optional(),
  }),
  custom: z.object({}),
  question: z.object({
    text: text(LIMITS.questionChars),
    /** foot: one quiet line at the bottom, no label. */
    style: z.enum(["bar", "card", "vertical", "stamp", "foot"]).optional(),
    stats: z.boolean().optional(),
  }),
} as const;

export type ComponentType = keyof typeof componentProps;
export const COMPONENT_TYPES = Object.keys(componentProps) as ComponentType[];

/** Human-readable purpose of each component, shown to the composer via list_components(). */
export const COMPONENT_PURPOSE: Record<ComponentType, string> = {
  mark: "Masthead mark of the publication",
  date: "Edition date: the largest type on the page, with month and weekday beside it (lunar optional; the solar term shows on its first day)",
  almanac: "Lunar date, year and solar term on its first day; optional, most days leave it out",
  headline: "Collected headline: verbatim pieces from different contributors",
  field:
    "Fragment field (the word cloud is its 'cloud' variant): every approved fragment has a place. dust: true shows only the top words as text and every other fragment as a faint dot, for a small, airy field",
  ink: "Overlay of every handwritten copy of one character",
  text: "Short editor line (yi / ji / note / label), at most 16 characters",
  stat: "A single number about today's page; optional, rarely needed",
  hours: "Submissions per hour over 24 hours; optional, rarely needed",
  shape: "Circle, rect, arc or dot grid in theme colors (no lines used as dividers)",
  custom: "Decorative graphic drawn by the editor (restricted SVG, no text), rasterized server-side",
  question: "Tomorrow's question, at most 24 characters; style foot keeps it to one quiet line",
};

type Mode = "composition" | "spec";

function layerSchemas<M extends Mode>(mode: M) {
  const size = mode === "composition" ? compSize : fixedSize;
  const box = mode === "composition" ? compBox : pxBox;
  const base = { id: layerId, box };
  const style = z.object({ ...commonStyle, size: size.optional() });
  const make = <T extends Exclude<ComponentType, "field" | "custom">>(type: T) =>
    z.object({ ...base, type: z.literal(type), props: style.extend(componentProps[type].shape) });
  const propsOptional = <T extends "mark" | "date" | "almanac" | "headline" | "hours">(type: T) =>
    z.object({ ...base, type: z.literal(type), props: style.extend(componentProps[type].shape).default({}) });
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
    make("stat"),
    propsOptional("hours"),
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
