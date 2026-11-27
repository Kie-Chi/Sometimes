import type {
  AlmanacData,
  Background,
  EncodedStrokes,
  FieldData,
  FontId,
  PxBox,
  Theme,
} from "@sometimes/spec";

export interface DateInfo {
  year: number;
  month: number;
  day: number;
  monthCn: string;
  monthEn: string;
  dayCn: string;
  fullCn: string;
  weekdayCn: string;
  weekdayEn: string;
  no: number;
}

export interface InkData {
  count: number;
  /** Distinct people who wrote it. */
  people: number;
  /** Sampled copies used for drawing. */
  items: EncodedStrokes[];
  /** Fragment ids of every copy. */
  srcs: string[];
}

/** Everything the stage needs besides the layers; assembled from an edition's data. */
export interface StageData {
  date: DateInfo;
  almanac: AlmanacData;
  headline: { text: string; src: string }[] | null;
  /** Most frequent words, most first (date styles drawn from them). */
  words: { text: string; srcs: string[] }[];
  inks: Record<string, InkData>;
  stats: { fragments: number; contributors: number; sites: number; glyphs: number };
  hours: number[];
}

/** Data a date style computes at assembly time; `srcs` are fragment ids it places (L8). */
export interface DatePrep {
  /** x, y pairs in box pixels. */
  p?: number[];
  /** Fragment ids per point, space-separated. */
  srcs?: string[];
  /** Font size the style fitted. */
  size?: number;
}

export interface StageLayer {
  id: string;
  type: string;
  box: PxBox;
  props: Record<string, unknown>;
  /** Field layers: positioned items. */
  field?: FieldData;
  /** Date layers: what the style prepared at assembly (e.g. dot positions). */
  date?: DatePrep;
  /** Custom layers: image URL. */
  src?: string;
}

export interface StageInput {
  /** Spec version it was written with (SPEC_VERSION); readers fall back to the image above their major. */
  specVersion?: string;
  canvas: { w: number; h: number };
  /** Font files by font id; missing ids fall back to local fonts. */
  fonts?: Partial<Record<FontId, string>>;
  theme: Theme;
  background: Background;
  layers: StageLayer[];
  data: StageData;
  seed: string;
}
