import type { Random } from "@sometimes/seed";
import type { GeneratorName, GeneratorParams } from "@sometimes/spec";
import type { BackgroundContext, Ctx } from "../paint";

export type Draw<G extends GeneratorName> = (
  x: Ctx,
  p: GeneratorParams<G>,
  c: BackgroundContext,
  r: Random,
) => void;

/** Tie a drawing to a generator id declared in @sometimes/spec, so its params are typed. */
export const drawer = <G extends GeneratorName>(id: G, draw: Draw<G>) => ({ id, draw });
