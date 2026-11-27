import { z } from "zod";
import { BACKGROUND_DEFS } from "./backgrounds";

export * from "./backgrounds";

type Def = (typeof BACKGROUND_DEFS)[number];
export type GeneratorName = Def["id"];
export const GENERATORS: GeneratorName[] = BACKGROUND_DEFS.map((d) => d.id);
export const generatorParams = Object.fromEntries(BACKGROUND_DEFS.map((d) => [d.id, d.params])) as {
  [D in Def as D["id"]]: D["params"];
};
export type GeneratorParams<G extends GeneratorName> = z.infer<(typeof generatorParams)[G]>;

type GenOut = { [D in Def as D["id"]]: { generator: D["id"]; params: z.output<D["params"]> } }[GeneratorName];
/** Params may be left out when an empty object is valid. */
type GenIn = {
  [D in Def as D["id"]]: Record<string, never> extends z.input<D["params"]>
    ? { generator: D["id"]; params?: z.input<D["params"]> }
    : { generator: D["id"]; params: z.input<D["params"]> };
}[GeneratorName];

const generators = BACKGROUND_DEFS.map((d) =>
  z.object({
    generator: z.literal(d.id),
    params: (d.params as z.ZodType).safeParse({}).success ? (d.params as z.ZodType).default({}) : d.params,
  }),
);

/** The quietest background, used wherever a page needs one and none was chosen. */
export const DEFAULT_BACKGROUND = { generator: "plain@1" } as const satisfies { generator: GeneratorName };

/** Label of a background for the editor (recent layouts). */
export const backgroundLabel = (g: string) =>
  g === "custom" ? "自定义背景" : (BACKGROUND_DEFS.find((d) => d.id === g)?.label ?? g);

type Custom<K extends string> = { generator: "custom" } & Record<K, string>;
const union = <K extends string>(key: K) =>
  z.discriminatedUnion("generator", [
    ...generators,
    z.object({ generator: z.literal("custom"), [key]: z.string().min(1) }),
  ] as unknown as [z.ZodObject, ...z.ZodObject[]]) as unknown as z.ZodType<
    GenOut | Custom<K>,
    GenIn | Custom<K>
  >;

/** Background in a published spec: a generator, or a rasterized custom image. */
export const background = union("src");

/** Background in a composition: custom carries the restricted SVG source (sanitized server-side, M2). */
export const compBackground = union("svg");
export type Background = z.infer<typeof background>;
export type CompBackground = z.infer<typeof compBackground>;
