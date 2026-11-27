import { z } from "zod";
import { hexColor } from "../common";
import { COLOR_ROLES } from "../tokens";
import { defineBackground } from "./define";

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

export default defineBackground({
  id: "recipe@1",
  label: "配方背景",
  purpose:
    "Compose your own background from up to 8 elements (wash, glow, lines, flow, rings, dots, grid, noise), drawn in order.",
  params: z.object({ layers: z.array(recipeElement).min(1).max(8) }).strict(),
  example: {
    theme: "paper",
    params: {
      layers: [
        { el: "wash", from: "paper", to: "accent", angle: 60, opacity: 0.3 },
        { el: "glow", color: "#e0a33a", at: [0.3, 0.2], radius: 0.5 },
        { el: "lines", angle: 30, gap: 18 },
        { el: "flow", count: 200, length: 16 },
        { el: "rings", at: [0.8, 0.9], count: 10, byHours: true },
        { el: "dots", gap: 20, jitter: 0.8 },
        { el: "grid", cell: 40 },
        { el: "noise", amount: 0.4 },
      ],
    },
  },
});
