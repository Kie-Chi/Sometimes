import { z } from "zod";
import { text } from "./common";
import { LIMITS } from "./tokens";

export { DATE_WEIGHTS, DEFAULT_DATE_STYLE } from "./date-base";

/**
 * How lint checks that the date leads (L9):
 * - "figure": a numeral at least DATE_MIN_FIGURE px and DATE_LEAD times any other text;
 * - "area": a drawn shape (an outline of the day, a stamp, a month grid) covering at least
 *   DATE_MIN_AREA of the canvas, with no other text as large as a date figure.
 */
export type DateHero = "figure" | "area";

/**
 * A way to draw today's date: the only place its name, purpose and options are declared. The
 * drawing lives in @sometimes/stage under the same id (a missing one fails to compile).
 */
export interface DateStyleDef<Id extends string = string, P extends z.ZodObject = z.ZodObject> {
  /** Versioned id; a published version never changes how it draws (see sometimes-contrib). */
  id: Id;
  label: string;
  /** What it looks like and when to use it, shown to the editor. */
  purpose: string;
  hero: DateHero;
  /** Style-specific options, passed as the date layer's `params`. */
  params: P;
  /** A typical use: drawn by the golden test and the examples. */
  example: { box: [number, number]; params: z.input<P> };
  /** Set once an edition using it is published (drawing locked by the golden test). */
  frozen?: boolean;
}

const define = <Id extends string, P extends z.ZodObject>(d: DateStyleDef<Id, P>) => d;

const weight = z.enum(["light", "regular", "bold"]);

export const DATE_STYLE_DEFS = [
  define({
    id: "numeral@1",
    label: "大数",
    purpose:
      "一个很大的阿拉伯数字，月份和星期小字排在旁边或下面；最稳的默认样式。info flank：数字居中，上下两枚小签写月份和星期，左右竖排农历和干支年",
    hero: "figure",
    params: z.object({
      weight: weight.optional(),
      info: z.enum(["side", "below", "none", "flank"]).optional(),
    }),
    example: { box: [620, 330], params: {} },
  }),
  define({
    id: "vertical@1",
    label: "汉字竖排",
    purpose: "中文数字「七日」竖排成一列，月份星期竖排在旁边；有书卷气，适合竖排的版面",
    hero: "figure",
    params: z.object({}),
    example: { box: [260, 720], params: {} },
  }),
  define({
    id: "words@1",
    label: "字成日",
    purpose: "今天的高频词一行行排满，被日数的轮廓裁出来：日期就是大家写的字",
    hero: "area",
    params: z.object({ info: z.boolean().optional() }),
    example: { box: [520, 560], params: {} },
  }),
  define({
    id: "dots@1",
    label: "点成日",
    purpose: "每位投稿人一个点，点只落在日数的轮廓里，聚成今天的日子",
    hero: "area",
    params: z.object({ info: z.boolean().optional() }),
    example: { box: [520, 560], params: {} },
  }),
  define({
    id: "month@1",
    label: "月历圈今日",
    purpose: "整月的小月历，今天被强调色圈出来；日历感最强，适合月初和换季",
    hero: "area",
    params: z.object({ weekStart: z.enum(["mon", "sun"]).optional() }),
    example: { box: [560, 500], params: {} },
  }),
  define({
    id: "postmark@1",
    label: "邮戳",
    purpose: "圆形日戳：上弧「有时」、中间一栏年月日、下弧期号，强调色；像寄出的一封信",
    hero: "area",
    params: z.object({}),
    example: { box: [440, 440], params: {} },
  }),
  define({
    id: "masthead@1",
    label: "报头行",
    purpose: "报纸报头：一行刊名和期号，下面是横跨的大号「月·日」，再一行星期和农历；刊物感最强，放在顶部",
    hero: "figure",
    params: z.object({ weight: weight.optional() }),
    example: { box: [760, 330], params: {} },
  }),
  define({
    id: "yicut@1",
    label: "宜切数",
    purpose:
      "大日数居中，中段被一行「宜 …」横切，切口镂空透出底色，宜字用强调色；line 照抄编辑写的宜。日历感最强的一种，自带强调色",
    hero: "figure",
    params: z.object({ line: text(LIMITS.noteChars), weight: weight.optional() }),
    example: { box: [620, 560], params: { line: "早一站下车走回家" } },
  }),
  define({
    id: "monthname@1",
    label: "西文月",
    purpose:
      "括号里的英文月名「(DECEMBER)」压在两位大数「09」上，星期和农历小字排在另一侧；西文杂志感，配 Bodoni 最好",
    hero: "figure",
    params: z.object({ weight: weight.optional() }),
    example: { box: [640, 400], params: {} },
  }),
] as const;

export type DateStyleId = (typeof DATE_STYLE_DEFS)[number]["id"];
export const DATE_STYLE_IDS = DATE_STYLE_DEFS.map((d) => d.id) as [DateStyleId, ...DateStyleId[]];
export const DATE_STYLES = Object.fromEntries(DATE_STYLE_DEFS.map((d) => [d.id, d])) as {
  [K in DateStyleId]: Extract<(typeof DATE_STYLE_DEFS)[number], { id: K }>;
};
