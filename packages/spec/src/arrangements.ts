import { z } from "zod";
import { singleChar } from "./common";

/**
 * A way to arrange the fragment field: the only place its name, purpose and options are declared.
 * Its layout function lives in @sometimes/field under the same id (a missing one fails to
 * compile). Every arrangement shows the top words as text and gives every contributor one dot.
 */
export interface ArrangementDef<Id extends string = string, P extends z.ZodObject = z.ZodObject> {
  /** Versioned id; a published version never changes how it lays out (see sometimes-contrib). */
  id: Id;
  label: string;
  /** What it looks like and on which days it fits, shown to the editor. */
  purpose: string;
  /** Shape arrangements draw their outline with the dots and must be large (lint). */
  shape: boolean;
  /** Its own few options (all optional), passed as the field layer's `params`. */
  params: P;
  /** A typical use: laid out by the golden test and the examples. */
  example: { box: [number, number]; params: z.input<P> };
  /** Set once an edition using it is published (layout locked by the golden test). */
  frozen?: boolean;
}

const define = <Id extends string, P extends z.ZodObject>(d: ArrangementDef<Id, P>) => d;
const top = (max: number) => z.number().int().min(0).max(max).optional();

export const ARRANGEMENT_DEFS = [
  define({
    id: "cloud@1",
    label: "字场",
    purpose: "居中密排，越常见越大，不旋转；通用，适合词多、分布均匀的日子",
    shape: false,
    params: z.object({ top: top(40) }),
    example: { box: [760, 620], params: {} },
  }),
  define({
    id: "grid@1",
    label: "网格",
    purpose: "等格网格，一格一个词，空格就是留白；最有刊物感，词少（十几个）时最好看",
    shape: false,
    params: z.object({ top: top(24), cols: z.number().int().min(2).max(6).optional() }),
    example: { box: [760, 560], params: {} },
  }),
  define({
    id: "timeline@1",
    label: "时间轴",
    purpose: "词按写下的时刻落在 0–24 点的基线上，越常见越大，基线下每人一个点；适合时间分布有起伏的日子",
    shape: false,
    params: z.object({ top: top(30) }),
    example: { box: [760, 520], params: {} },
  }),
  define({
    id: "circle@1",
    label: "圆",
    purpose: "一个大圆，由每人一个点画出，头部词在圆内；像月亮和太阳，月相、冬至这类日子或平日默认",
    shape: true,
    params: z.object({ top: top(20) }),
    example: { box: [620, 620], params: {} },
  }),
  define({
    id: "arch@1",
    label: "拱",
    purpose: "上圆下方的拱门，由每人一个点画出，头部词在拱内；像门和窗，适合「出发」「回家」的日子",
    shape: true,
    params: z.object({ top: top(20) }),
    example: { box: [540, 820], params: {} },
  }),
  define({
    id: "glyph@1",
    label: "字中字",
    purpose:
      "一个大字（默认今天的日数，或 char 指定的头部字）由每人一个点画出，几个头部词填在里面；头部词非常集中的日子，一个月最多几次",
    shape: true,
    params: z.object({ char: singleChar.optional(), top: top(12) }),
    example: { box: [620, 620], params: {} },
  }),
] as const;

export type ArrangementId = (typeof ARRANGEMENT_DEFS)[number]["id"];
export const ARRANGEMENT_IDS = ARRANGEMENT_DEFS.map((d) => d.id) as [ArrangementId, ...ArrangementId[]];
export const ARRANGEMENTS = Object.fromEntries(ARRANGEMENT_DEFS.map((d) => [d.id, d])) as {
  [K in ArrangementId]: Extract<(typeof ARRANGEMENT_DEFS)[number], { id: K }>;
};
export const DEFAULT_ARRANGEMENT: ArrangementId = "cloud@1";
