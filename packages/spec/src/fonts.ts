/** What a font may be used for: the day numeral, running text (headline, words), small notes. */
export const FONT_ROLES = ["day", "text", "note"] as const;
export type FontRole = (typeof FONT_ROLES)[number];

/**
 * A typeface the page may use: the only place its name, roles, license and source are declared.
 * Files are fetched (sha256-checked) into the font directory and never committed; every edition
 * ships a subset with just the characters it shows.
 */
export interface FontDef<Id extends string = string> {
  /** Versioned id: a different file (new glyphs) is a new version, like background generators. */
  id: Id;
  /** Name shown to the editor. */
  label: string;
  /** What it looks like and when to use it, shown to the editor in list_components. */
  purpose: string;
  roles: readonly FontRole[];
  /** Local fonts used until (or instead of) the file: readers without it still see a close face. */
  fallback: string;
  /** Weight range the file covers (variable fonts) or its single weight. */
  weights: readonly [number, number];
  /** Only licenses that allow commercial use, embedding and subsetting. */
  license: "OFL-1.1";
  /** Upstream project. */
  home: string;
  /** Pinned file and its sha256 (the fetch script refuses anything else). */
  source: { url: string; sha256: string };
  /** Published: glyphs locked by the golden test (see sometimes-contrib). */
  frozen?: boolean;
}

const GF = "https://raw.githubusercontent.com/google/fonts/5026800714d07231937d92eb4cceabf06e05d74e/ofl";

export const FONT_DEFS = [
  {
    id: "songti@1",
    label: "宋体（思源宋体）",
    purpose: "默认。端正的宋体，日数、集句、正文都用它；细字重做大日数最像报纸刊头",
    roles: ["day", "text", "note"],
    fallback: "Noto Serif CJK SC, Source Han Serif SC, Songti SC, STSong, serif",
    weights: [200, 900],
    license: "OFL-1.1",
    home: "https://github.com/notofonts/noto-cjk",
    source: {
      url: `${GF}/notoserifsc/NotoSerifSC%5Bwght%5D.ttf`,
      sha256: "050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9",
    },
  },
  {
    id: "hei@1",
    label: "黑体（思源黑体）",
    purpose: "干净的黑体，适合小字注释、邮戳和报头行；做大日数显得现代、硬朗",
    roles: ["day", "text", "note"],
    fallback:
      "Noto Sans CJK SC, Source Han Sans SC, PingFang SC, Hiragino Sans GB, Microsoft YaHei, sans-serif",
    weights: [100, 900],
    license: "OFL-1.1",
    home: "https://github.com/notofonts/noto-cjk",
    source: {
      url: `${GF}/notosanssc/NotoSansSC%5Bwght%5D.ttf`,
      sha256: "a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da",
    },
  },
  {
    id: "kai@1",
    label: "楷体（霞鹜文楷）",
    purpose: "温和的楷体，像手写；适合集句和明日一问，汉字竖排的日期也合适",
    roles: ["day", "text", "note"],
    fallback: "LXGW WenKai, Kaiti SC, STKaiti, KaiTi, serif",
    weights: [400, 400],
    license: "OFL-1.1",
    home: "https://github.com/lxgw/LxgwWenKai",
    source: {
      url: "https://github.com/lxgw/LxgwWenKai/releases/download/v1.530/LXGWWenKai-Regular.ttf",
      sha256: "2d73eea94ad808999d90c0000c239a84a33b09d4bc6ab6c5b8bbf1eda8a7fc8b",
    },
  },
  {
    id: "xiaowei@1",
    label: "小薇（站酷小薇）",
    purpose: "瘦长带装饰的标题宋，文艺；适合一句话的集句或竖排日期，不宜做小字",
    roles: ["day", "text"],
    fallback: "Songti SC, STSong, serif",
    weights: [400, 400],
    license: "OFL-1.1",
    home: "https://github.com/googlefonts/zcool-xiaowei",
    source: {
      url: `${GF}/zcoolxiaowei/ZCOOLXiaoWei-Regular.ttf`,
      sha256: "a42b620140f493db42f741351dfbf343c0936d58588ee8004b8b2a218d997ff1",
    },
  },
  {
    id: "bodoni@1",
    label: "波多尼（Bodoni Moda）",
    purpose: "粗细对比强烈的西文衬线，只用于阿拉伯数字的大日数，像杂志封面",
    roles: ["day"],
    fallback: "Didot, Bodoni 72, serif",
    weights: [400, 900],
    license: "OFL-1.1",
    home: "https://github.com/indestructible-type/Bodoni",
    source: {
      url: `${GF}/bodonimoda/BodoniModa%5Bopsz,wght%5D.ttf`,
      sha256: "550f5e34ee0a828d7941b1fe9bc58b34e5260d3f33a61532e6d0a0114e79a5cf",
    },
  },
] as const satisfies readonly FontDef[];

export type FontId = (typeof FONT_DEFS)[number]["id"];
export const FONT_IDS = FONT_DEFS.map((f) => f.id) as [FontId, ...FontId[]];
export const FONTS = Object.fromEntries(FONT_DEFS.map((f) => [f.id, f as FontDef<FontId>])) as Record<
  FontId,
  FontDef<FontId>
>;

/** The face each role gets when a layer names none. */
export const DEFAULT_FONT: Record<FontRole, FontId> = { day: "songti@1", text: "songti@1", note: "songti@1" };

/** File name of a font, in the font directory (full file) and beside a spec (its subset). */
export const fontFile = (id: FontId, ext: "ttf" | "woff2") => `${id.replace("@", "-")}.${ext}`;
