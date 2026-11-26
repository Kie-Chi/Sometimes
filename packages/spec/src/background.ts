import { z } from "zod";
import { hexColor, singleChar } from "./common";
import { COLOR_ROLES } from "./tokens";

const unit = z.number().min(0).max(1);

const roleOrHex = z.union([z.enum(COLOR_ROLES), hexColor]);
const op = (max = 0.6) => z.number().min(0).max(max).optional();
const uv = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional();

/** Elements of the background recipe DSL recipe@1 (03 §2.2); drawn in order over the paper. */
export const recipeElement = z.discriminatedUnion("el", [
  z
    .object({
      el: z.literal("wash"),
      from: roleOrHex.optional(),
      to: roleOrHex.optional(),
      angle: z.number().min(-180).max(180).optional(),
      opacity: op(1),
    })
    .strict(),
  z
    .object({
      el: z.literal("glow"),
      color: roleOrHex.optional(),
      at: uv,
      radius: z.number().min(0.05).max(2).optional(),
      opacity: op(),
    })
    .strict(),
  z
    .object({
      el: z.literal("lines"),
      color: roleOrHex.optional(),
      angle: z.number().min(-180).max(180).optional(),
      gap: z.number().min(4).max(200).optional(),
      width: z.number().min(0.5).max(8).optional(),
      opacity: op(),
    })
    .strict(),
  z
    .object({
      el: z.literal("flow"),
      color: roleOrHex.optional(),
      count: z.number().int().min(1).max(2000).optional(),
      length: z.number().int().min(2).max(120).optional(),
      scale: z.number().min(0.0005).max(0.02).optional(),
      angle: z.number().min(-180).max(180).optional(),
      opacity: op(),
    })
    .strict(),
  z
    .object({
      el: z.literal("rings"),
      color: roleOrHex.optional(),
      at: uv,
      count: z.number().int().min(1).max(48).optional(),
      gap: z.number().min(4).max(200).optional(),
      byHours: z.boolean().optional(),
      opacity: op(),
    })
    .strict(),
  z
    .object({
      el: z.literal("dots"),
      color: roleOrHex.optional(),
      gap: z.number().min(6).max(200).optional(),
      radius: z.number().min(0.5).max(10).optional(),
      jitter: z.number().min(0).max(1).optional(),
      opacity: op(),
    })
    .strict(),
  z
    .object({
      el: z.literal("grid"),
      color: roleOrHex.optional(),
      cell: z.number().min(10).max(200).optional(),
      margin: z.number().min(0).max(200).optional(),
      opacity: op(),
    })
    .strict(),
  z.object({ el: z.literal("noise"), amount: z.number().min(0).max(1).optional() }).strict(),
]);
export type RecipeElement = z.infer<typeof recipeElement>;

export const generatorParams = {
  "plain@1": z.object({}).strict(),
  "inkflow@1": z
    .object({ tint: hexColor, density: unit, flow: z.number().min(-180).max(180), inkFrom: singleChar })
    .partial()
    .strict(),
  "ripple@1": z
    .object({ tint: hexColor, center: z.tuple([unit, unit]) })
    .partial()
    .strict(),
  "grain@1": z
    .object({ tint: hexColor, grid: z.number().min(30).max(200) })
    .partial()
    .strict(),
  "stars@1": z.object({ tint: hexColor }).partial().strict(),
  "recipe@1": z.object({ layers: z.array(recipeElement).min(1).max(8) }).strict(),
} as const;
export type GeneratorName = keyof typeof generatorParams;
export const GENERATORS = Object.keys(generatorParams) as GeneratorName[];
export type GeneratorParams<G extends GeneratorName> = z.infer<(typeof generatorParams)[G]>;

const generators = [
  z.object({ generator: z.literal("plain@1"), params: generatorParams["plain@1"].default({}) }),
  z.object({ generator: z.literal("inkflow@1"), params: generatorParams["inkflow@1"].default({}) }),
  z.object({ generator: z.literal("ripple@1"), params: generatorParams["ripple@1"].default({}) }),
  z.object({ generator: z.literal("grain@1"), params: generatorParams["grain@1"].default({}) }),
  z.object({ generator: z.literal("stars@1"), params: generatorParams["stars@1"].default({}) }),
  z.object({ generator: z.literal("recipe@1"), params: generatorParams["recipe@1"] }),
] as const;

/** Background in a published spec: a generator, or a rasterized custom image. */
export const background = z.discriminatedUnion("generator", [
  ...generators,
  z.object({ generator: z.literal("custom"), src: z.string().min(1) }),
]);

/** Background in a composition: custom carries the restricted SVG source (sanitized server-side, M2). */
export const compBackground = z.discriminatedUnion("generator", [
  ...generators,
  z.object({ generator: z.literal("custom"), svg: z.string().min(1) }),
]);
export type Background = z.infer<typeof background>;
export type CompBackground = z.infer<typeof compBackground>;
