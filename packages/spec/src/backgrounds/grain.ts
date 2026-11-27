import { z } from "zod";
import { hexColor } from "../common";
import { defineBackground } from "./define";

export default defineBackground({
  id: "grain@1",
  label: "稿纸格",
  purpose: "Manuscript-paper grid lines on grained paper.",
  params: z
    .object({ tint: hexColor, grid: z.number().min(30).max(200) })
    .partial()
    .strict(),
  example: { theme: "kraft", params: { grid: 60 } },
});
