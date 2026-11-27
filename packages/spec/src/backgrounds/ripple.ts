import { z } from "zod";
import { hexColor } from "../common";
import { unit } from "./common";
import { defineBackground } from "./define";

export default defineBackground({
  id: "ripple@1",
  label: "水纹",
  purpose: "Concentric rings around a point, one per hour; busier hours draw stronger rings.",
  params: z
    .object({ tint: hexColor, center: z.tuple([unit, unit]) })
    .partial()
    .strict(),
  example: { theme: "celadon", params: { center: [0.8, 0.6] } },
});
