declare module "subset-font" {
  export default function subsetFont(
    font: Uint8Array,
    text: string,
    opts?: {
      targetFormat?: "sfnt" | "woff" | "woff2";
      variationAxes?: Record<string, number | { min: number; max: number }>;
    },
  ): Promise<Buffer>;
}
