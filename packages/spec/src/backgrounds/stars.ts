import { z } from "zod";
import { hexColor } from "../common";
import { defineBackground } from "./define";

export default defineBackground({
  id: "stars@1",
  label: "星空",
  purpose: "A night sky glow with one star per contributor; for dark themes.",
  params: z.object({ tint: hexColor }).partial().strict(),
  example: { theme: "night", params: {} },
});
