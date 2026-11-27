import { z } from "zod";
import { defineBackground } from "./define";

export default defineBackground({
  id: "plain@1",
  label: "素底",
  purpose: "Plain paper with a light grain; the quietest choice.",
  params: z.object({}).strict(),
  example: { theme: "paper", params: {} },
});
