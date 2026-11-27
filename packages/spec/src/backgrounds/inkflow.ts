import { z } from "zod";
import { hexColor, singleChar } from "../common";
import { unit } from "./common";
import { defineBackground } from "./define";

export default defineBackground({
  id: "inkflow@1",
  label: "墨流",
  purpose:
    "Faint ink washes and flow lines; inkFrom traces one handwritten copy of that character very lightly.",
  params: z
    .object({ tint: hexColor, density: unit, flow: z.number().min(-180).max(180), inkFrom: singleChar })
    .partial()
    .strict(),
  example: { theme: "paper", params: { density: 0.6, flow: 30 } },
});
