import {
  ARRANGEMENTS,
  type ArrangementId,
  CANVAS,
  DATE_STYLES,
  type DateStyleId,
  DEFAULT_ARRANGEMENT,
  DEFAULT_DATE_STYLE,
  LIMITS,
  MAX_TEXT_ROTATION,
  MIN_CONTRAST,
  MIN_FONT_SIZE,
  REQUIRED_TYPES,
  SAFE_MARGIN,
  SIZE_TOKENS,
  TEXT_TYPES,
} from "@sometimes/spec";

type Box = [number, number, number, number];

export interface LintLayer {
  id: string;
  type: string;
  box: Box;
  props: Record<string, unknown>;
  /** Byte size of a custom layer's SVG source. */
  bytes?: number;
}

export interface LintInput {
  canvas: { w: number; h: number };
  layers: LintLayer[];
  /** Rendered bounds and resolved fit sizes, from the stage. */
  measured: Record<
    string,
    { box: Box; fs?: number; core?: Box; accent?: boolean; digits?: number; words?: number }
  >;
  /** Font ids the page draws with, from the stage (L17). */
  fonts?: string[];
  /** Worst sampled contrast against the background per text layer, from the stage. */
  contrast: Record<string, number>;
  coverage: { missingKinds: string[]; lostChars: string[]; uncoveredContributors: string[] };
  hasSentences: boolean;
  /** Recent editions to compare layouts with (L7). */
  recent?: { name: string; fingerprint: string; arrangement?: string }[];
  similarityThreshold?: number;
}

export type Rule =
  | "L1"
  | "L2"
  | "L3"
  | "L4"
  | "L5"
  | "L6"
  | "L7"
  | "L8"
  | "L9"
  | "L10"
  | "L11"
  | "L12"
  | "L13"
  | "L14"
  | "L15"
  | "L16"
  | "L17"
  | "L18"
  | "L19"
  | "L20"
  | "L21";
export interface Issue {
  rule: Rule;
  layer: string;
  detail: string;
}

/** L10: share of the canvas content may cover, and the smallest whole empty block required. */
export const MAX_OCCUPANCY = 0.45;
export const MIN_EMPTY_BLOCK = 0.12;
/**
 * L11: what makes a layer a hero besides the date. fieldTop: a field showing at most this many
 * words is a quiet ground of dots (the skill's headline and ink directions), not the words' page.
 */
export const HERO = { headlineFs: 40, inkSide: 240, fieldShare: 0.1, fieldTop: 6 } as const;
const CELL = 30;

/** The date figure must be at least this large and this many times any other text (L9). */
export const DATE_MIN_FIGURE = 160;
export const DATE_LEAD = 1.6;
/** A date drawn as a shape (DATE_STYLES hero "area") covers at least this share of the canvas (L9). */
export const DATE_MIN_AREA = 0.1;
/**
 * The fixed skeleton of a page (L12–L21; research section 七). Shares are of the canvas width.
 * Furniture (mark) is not an element and keeps its own margin.
 */
export const SKELETON = {
  /** L12: at most this many elements (date with its meta, headline, field, question, one extra). */
  elements: 5,
  /** L13: whitespace between any two heroes (date, headline, field). */
  heroGap: 0.1,
  /** L14: margin on every side. */
  margin: 0.08,
  /** L15: text sizes fall into at most this many levels... */
  sizeLevels: 3,
  /** ...each at least this many times the next; sizes closer than SIZE_SAME are one level. */
  sizeStep: 1.6,
  /** L16: places the accent color appears. */
  accents: 1,
  /** L17: font faces on a page. */
  fonts: 2,
  /** L18: width of a shape arrangement. */
  shapeWidth: 0.55,
  /** L19: words drawn as text in a field. */
  fieldWords: 40,
  /** L20: text layers besides the date that show a number (the people count). */
  numbers: 1,
} as const;
const SIZE_SAME = 1.15;
const HERO_TYPES = new Set(["date", "headline", "field"]);

/** How many recent editions a layout is compared with (L7). */
export const RECENT_EDITIONS = 7;

export const RULES: [Rule, string][] = [
  ["L1", "必需组件齐全"],
  ["L2", `画布内、边距 ≥ ${SAFE_MARGIN}、不溢出`],
  ["L3", "文字组件互不重叠"],
  ["L4", `字号 ≥ ${MIN_FONT_SIZE}、文字旋转 ≤ ${MAX_TEXT_ROTATION}°`],
  ["L5", `文字对比度 ≥ ${MIN_CONTRAST}`],
  ["L6", `图层 ≤ ${LIMITS.layers}、field ≤ ${LIMITS.fields}、custom ≤ ${LIMITS.customs}`],
  ["L7", `与近 ${RECENT_EDITIONS} 期不雷同`],
  ["L8", "每种碎片都有位置"],
  ["L9", "日期是全页最大的字（形状类日期样式：面积 ≥ 画布的 10%）"],
  ["L10", `留白：内容占画布 ≤ ${Math.round(MAX_OCCUPANCY * 100)}%，且留出一整块空白`],
  ["L11", "除日期外只有一个主角"],
  ["L12", `元素 ≤ ${SKELETON.elements}`],
  ["L13", `主角两两间距 ≥ 画布宽的 ${SKELETON.heroGap * 100}%`],
  ["L14", `四边边距 ≥ 画布宽的 ${SKELETON.margin * 100}%`],
  ["L15", `字号最多 ${SKELETON.sizeLevels} 级，相邻 ≥ ${SKELETON.sizeStep} 倍`],
  ["L16", `强调色每页 ${SKELETON.accents} 处`],
  ["L17", `字体 ≤ ${SKELETON.fonts} 种`],
  ["L18", `形状类排法宽 ≥ 画布宽的 ${SKELETON.shapeWidth * 100}%`],
  ["L19", `碎片场 ≤ ${SKELETON.fieldWords} 个词`],
  ["L20", "全页只有一个数字（人数）"],
  ["L21", "连续两期排法不同"],
];

const TEXTY = new Set<string>(TEXT_TYPES);
const overlap = (a: Box, b: Box) => [
  Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]),
  Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]),
];
const r0 = (n: number) => Math.round(n);

/** Coarse 6 x 10 occupancy grid of layer categories, used for similarity (L7). */
export function fingerprint(layers: LintLayer[], canvas = { w: 900, h: 1500 }): string {
  const cat: Record<string, string> = {
    date: "d",
    headline: "h",
    field: "f",
    ink: "i",
    question: "q",
    custom: "g",
    shape: "g",
  };
  let s = "";
  for (let r = 0; r < 10; r++)
    for (let c = 0; c < 6; c++) {
      const x = ((c + 0.5) * canvas.w) / 6;
      const y = ((r + 0.5) * canvas.h) / 10;
      let hit = ".";
      for (const l of layers) {
        const [a, b, w, h] = l.box;
        if (x >= a && x <= a + w && y >= b && y <= b + h) hit = cat[l.type] ?? "t";
      }
      s += hit;
    }
  return s;
}

/** Layouts more similar than this to a recent edition fail L7. */
export const SIMILARITY_THRESHOLD = 0.72;

/** Share of matching cells between two fingerprints. */
export function fingerprintSimilarity(fa: string, fb: string): number {
  let m = 0;
  for (let i = 0; i < fa.length; i++) if (fa[i] === fb[i]) m++;
  return m / fa.length;
}

export function similarity(a: LintLayer[], b: LintLayer[]): number {
  return fingerprintSimilarity(fingerprint(a), fingerprint(b));
}

export interface LintResult {
  ok: boolean;
  issues: Issue[];
  checks: { rule: Rule; label: string; pass: boolean }[];
  maxSimilarity: number;
  similarTo: string;
}

/** Lint rules L1–L9 (01 FR-CP-5) over a rendered composition. */
export function lint(input: LintInput): LintResult {
  const { layers: L, measured, canvas } = input;
  const issues: Issue[] = [];
  const add = (rule: Rule, layer: string, detail: string) => issues.push({ rule, layer, detail });
  const mb = (l: LintLayer) => measured[l.id]?.box ?? l.box;

  // L1
  const types = new Set(L.map((l) => l.type));
  for (const t of [...REQUIRED_TYPES, ...(input.hasSentences ? ["headline"] : [])])
    if (!types.has(t)) add("L1", "-", `缺少必需组件 ${t}`);

  // L2
  for (const l of L) {
    const m = measured[l.id]?.box;
    if (m && TEXTY.has(l.type)) {
      const b = l.box;
      const o = Math.max(b[0] - m[0], b[1] - m[1], m[0] + m[2] - b[0] - b[2], m[1] + m[3] - b[1] - b[3]);
      if (o > 4) add("L2", l.id, `内容溢出 box ${r0(o)}px（实测 [${m.map(r0).join(", ")}]）`);
    }
    const [x, y, w, h] = mb(l);
    if (
      x < SAFE_MARGIN ||
      y < SAFE_MARGIN ||
      x + w > canvas.w - SAFE_MARGIN ||
      y + h > canvas.h - SAFE_MARGIN
    )
      add("L2", l.id, `越界：[${l.box.map(r0).join(", ")}] 超出安全边距 ${SAFE_MARGIN}`);
  }

  // L3
  const T = L.filter((l) => TEXTY.has(l.type));
  for (let i = 0; i < T.length; i++)
    for (let j = i + 1; j < T.length; j++) {
      const [ow, oh] = overlap(mb(T[i]!), mb(T[j]!));
      if (ow! > 2 && oh! > 2) add("L3", T[i]!.id, `与 ${T[j]!.id} 重叠 ${r0(ow!)}×${r0(oh!)}`);
    }

  // L4
  for (const l of L) {
    const size = l.props.size;
    const fixed =
      typeof size === "number"
        ? size
        : typeof size === "string" && size !== "fit"
          ? SIZE_TOKENS[size as keyof typeof SIZE_TOKENS]
          : undefined;
    const fs = measured[l.id]?.fs ?? fixed;
    if (fs !== undefined && fs < MIN_FONT_SIZE)
      add(
        "L4",
        l.id,
        `字号 ${r0(fs)} < ${MIN_FONT_SIZE}${size === "fit" ? "（fit 已缩到下限仍放不下）" : ""}`,
      );
    const rot = typeof l.props.rotate === "number" ? l.props.rotate : 0;
    if (TEXTY.has(l.type) && Math.abs(rot) > MAX_TEXT_ROTATION)
      add("L4", l.id, `文字旋转 ${rot}° 超过 ±${MAX_TEXT_ROTATION}°`);
  }

  // L5: sampled background contrast, and text placed over a fragment field.
  const F = L.filter((l) => l.type === "field");
  for (const [id, c] of Object.entries(input.contrast))
    if (c < MIN_CONTRAST) add("L5", id, `背景对比度 ${c} < ${MIN_CONTRAST}`);
  for (const t of T.filter((l) => l.type !== "ink"))
    for (const f of F) {
      const [ow, oh] = overlap(t.box, f.box);
      if (ow! > 40 && oh! > 20) add("L5", t.id, `落在碎片场 ${f.id} 上，文字下方有碎片`);
    }

  // L6
  if (L.length > LIMITS.layers) add("L6", "-", `图层 ${L.length} > ${LIMITS.layers}`);
  if (F.length > LIMITS.fields) add("L6", "-", `field 图层 ${F.length} > ${LIMITS.fields}`);
  const customs = L.filter((l) => l.type === "custom");
  if (customs.length > LIMITS.customs) add("L6", "-", `custom ${customs.length} > ${LIMITS.customs}`);
  for (const c of customs)
    if ((c.bytes ?? 0) > LIMITS.customBytes) add("L6", c.id, `custom ${c.bytes}B > ${LIMITS.customBytes}B`);

  // L7
  let maxSimilarity = 0;
  let similarTo = "";
  const fp = fingerprint(L, input.canvas);
  for (const r of input.recent ?? []) {
    const s = fingerprintSimilarity(fp, r.fingerprint);
    if (s > maxSimilarity) [maxSimilarity, similarTo] = [s, r.name];
  }
  const threshold = input.similarityThreshold ?? SIMILARITY_THRESHOLD;
  if (maxSimilarity > threshold)
    add("L7", "-", `与「${similarTo}」版面相似度 ${(maxSimilarity * 100).toFixed(0)}%`);

  // L8
  const kindName: Record<string, string> = { words: "词", glyphs: "手写字", sentences: "句子" };
  for (const k of input.coverage.missingKinds)
    add("L8", "-", `今天有${kindName[k] ?? k}，但没有任何碎片场承载`);
  if (input.coverage.lostChars.length)
    add("L8", "-", `手写的「${input.coverage.lostChars.join("」「")}」没有图层承载`);
  if (input.coverage.uncoveredContributors.length)
    add("L8", "-", `${input.coverage.uncoveredContributors.length} 位作者在页上没有任何碎片`);

  // Text size: the fitted size, else the fixed size token.
  const fsOf = (l: LintLayer) => {
    const size = l.props.size;
    return (
      measured[l.id]?.fs ??
      (typeof size === "number"
        ? size
        : typeof size === "string" && size !== "fit"
          ? SIZE_TOKENS[size as keyof typeof SIZE_TOKENS]
          : undefined)
    );
  };
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  // L9: the date leads, as a figure or (shape styles) by its area.
  const date = L.find((l) => l.type === "date");
  if (date) {
    let top = 0;
    let topId = "";
    for (const l of T) {
      if (l === date || l.type === "ink") continue;
      const fs = fsOf(l);
      if (fs !== undefined && fs > top) [top, topId] = [fs, l.id];
    }
    const style = DATE_STYLES[(date.props.style as DateStyleId | undefined) ?? DEFAULT_DATE_STYLE];
    const dfs = measured[date.id]?.fs;
    if (style.hero === "area") {
      const b = measured[date.id]?.box ?? date.box;
      const share = (b[2] * b[3]) / (CANVAS.w * CANVAS.h);
      if (share < DATE_MIN_AREA)
        add(
          "L9",
          date.id,
          `日期（${style.label}）只占画布 ${pct(share)}，至少 ${pct(DATE_MIN_AREA)}，放大它的 box`,
        );
      else if (top >= DATE_MIN_FIGURE)
        add("L9", date.id, `${topId} 字号 ${r0(top)} 和日期抢主角，缩到 ${DATE_MIN_FIGURE} 以下`);
    } else if (dfs !== undefined) {
      if (dfs < DATE_MIN_FIGURE)
        add("L9", date.id, `日期字号 ${r0(dfs)} < ${DATE_MIN_FIGURE}，放大日期的 box`);
      else if (top * DATE_LEAD > dfs)
        add("L9", date.id, `日期字号 ${r0(dfs)} 不到 ${topId} 字号 ${r0(top)} 的 ${DATE_LEAD} 倍`);
    }
  }

  // L10: whitespace. Content is every layer's rendered bounds (a field counts its words and
  // glyphs only; its dots are texture) on a 30px grid.
  const area = (b: Box) => Math.max(0, b[2]) * Math.max(0, b[3]);
  const contentBox = (l: LintLayer) => measured[l.id]?.core ?? measured[l.id]?.box ?? l.box;
  const cols = Math.ceil(canvas.w / CELL);
  const rows = Math.ceil(canvas.h / CELL);
  const full = new Uint8Array(cols * rows);
  for (const l of L) {
    const [x, y, w, h] = contentBox(l);
    for (let r = Math.max(0, Math.floor(y / CELL)); r < Math.min(rows, Math.ceil((y + h) / CELL)); r++)
      for (let c = Math.max(0, Math.floor(x / CELL)); c < Math.min(cols, Math.ceil((x + w) / CELL)); c++)
        full[r * cols + c] = 1;
  }
  const used = full.reduce((s, v) => s + v, 0) / full.length;
  if (used > MAX_OCCUPANCY)
    add("L10", "-", `内容占画布 ${Math.round(used * 100)}% > ${MAX_OCCUPANCY * 100}%，删掉或缩小次要组件`);
  else {
    // Largest empty rectangle (histogram method), in canvas share.
    const hist = new Array<number>(cols).fill(0);
    let best = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) hist[c] = full[r * cols + c] ? 0 : hist[c]! + 1;
      const st: number[] = [];
      for (let c = 0; c <= cols; c++) {
        const hc = c < cols ? hist[c]! : 0;
        while (st.length && hist[st[st.length - 1]!]! >= hc) {
          const top = hist[st.pop()!]!;
          const left = st.length ? st[st.length - 1]! + 1 : 0;
          best = Math.max(best, top * (c - left));
        }
        st.push(c);
      }
    }
    const share = best / (cols * rows);
    if (share < MIN_EMPTY_BLOCK)
      add(
        "L10",
        "-",
        `最大的一整块空白只占 ${Math.round(share * 100)}% < ${MIN_EMPTY_BLOCK * 100}%，把组件靠拢、让出一块空白`,
      );
  }

  // L11: besides the date, at most one hero (a large headline, a large ink, or a loud field).
  // A field showing few words is a ground of dots under another hero, however large.
  const heroes = L.filter((l) => {
    if (l.type === "headline") return (fsOf(l) ?? 0) >= HERO.headlineFs;
    if (l.type === "ink") return Math.min(l.box[2], l.box[3]) >= HERO.inkSide;
    if (l.type === "field")
      return (
        area(contentBox(l)) >= HERO.fieldShare * canvas.w * canvas.h &&
        (measured[l.id]?.words ?? Number.POSITIVE_INFINITY) > HERO.fieldTop
      );
    return false;
  });
  if (heroes.length > 1)
    add(
      "L11",
      heroes.map((l) => l.id).join(","),
      `主角太多：${heroes.map((l) => l.id).join("、")}。只留一个，其余缩小（集句字号 < ${HERO.headlineFs}、叠写边长 < ${HERO.inkSide}、碎片场减小 top）`,
    );

  skeleton(input, add, mb, fsOf);

  return {
    ok: issues.length === 0,
    issues,
    checks: RULES.map(([rule, label]) => ({ rule, label, pass: !issues.some((i) => i.rule === rule) })),
    maxSimilarity,
    similarTo,
  };
}

/** L12–L21: the fixed skeleton (SKELETON). */
function skeleton(
  input: LintInput,
  add: (rule: Rule, layer: string, detail: string) => void,
  mb: (l: LintLayer) => Box,
  fsOf: (l: LintLayer) => number | undefined,
) {
  const { layers: L, measured, canvas } = input;
  const W = canvas.w;
  const els = L.filter((l) => l.type !== "mark");
  if (els.length > SKELETON.elements)
    add("L12", "-", `元素 ${els.length} 个 > ${SKELETON.elements}，删掉最不要紧的一个`);

  const heroBox = (l: LintLayer) => (l.type === "field" ? (measured[l.id]?.core ?? mb(l)) : mb(l));
  const heroes = L.filter((l) => HERO_TYPES.has(l.type));
  for (let i = 0; i < heroes.length; i++)
    for (let j = i + 1; j < heroes.length; j++) {
      const [a, b] = [heroBox(heroes[i]!), heroBox(heroes[j]!)];
      const gap = Math.max(b[0] - a[0] - a[2], a[0] - b[0] - b[2], b[1] - a[1] - a[3], a[1] - b[1] - b[3]);
      if (gap < SKELETON.heroGap * W)
        add(
          "L13",
          heroes[i]!.id,
          `与 ${heroes[j]!.id} 只隔 ${r0(gap)}px < ${r0(SKELETON.heroGap * W)}，拉开它们`,
        );
    }

  const m = SKELETON.margin * W;
  for (const l of els) {
    const [x, y, w, h] = mb(l);
    const worst = Math.min(x, y, canvas.w - x - w, canvas.h - y - h);
    if (worst < m - 1) add("L14", l.id, `离画布边只有 ${r0(worst)}px < ${r0(m)}`);
  }

  const sizes = [
    ...new Set(
      L.filter((l) => TEXTY.has(l.type) && l.type !== "ink" && l.type !== "mark")
        .map(fsOf)
        .filter((v): v is number => v !== undefined)
        .map(r0),
    ),
  ].sort((a, b) => b - a);
  let levels = sizes.length ? 1 : 0;
  for (let i = 1; i < sizes.length; i++) {
    const ratio = sizes[i - 1]! / sizes[i]!;
    if (ratio < SIZE_SAME) continue;
    levels++;
    if (ratio < SKELETON.sizeStep)
      add(
        "L15",
        "-",
        `字号 ${sizes[i - 1]} 和 ${sizes[i]} 只差 ${ratio.toFixed(2)} 倍，并成一级或拉开到 ${SKELETON.sizeStep} 倍`,
      );
  }
  if (levels > SKELETON.sizeLevels)
    add("L15", "-", `字号有 ${levels} 级（${sizes.join("、")}）> ${SKELETON.sizeLevels}`);

  const accents = L.filter((l) => measured[l.id]?.accent);
  if (accents.length > SKELETON.accents)
    add(
      "L16",
      accents.map((l) => l.id).join(","),
      `强调色出现在 ${accents.map((l) => l.id).join("、")}，只留一处`,
    );

  if ((input.fonts?.length ?? 0) > SKELETON.fonts)
    add("L17", "-", `用了 ${input.fonts!.length} 种字体（${input.fonts!.join("、")}）> ${SKELETON.fonts}`);

  for (const l of L.filter((x) => x.type === "field")) {
    const arr = ARRANGEMENTS[(l.props.arrangement as ArrangementId | undefined) ?? DEFAULT_ARRANGEMENT];
    if (arr?.shape && l.box[2] < r0(SKELETON.shapeWidth * W))
      add("L18", l.id, `${arr.label}宽 ${r0(l.box[2])} < ${r0(SKELETON.shapeWidth * W)}，形状要画大`);
    const n = measured[l.id]?.words ?? 0;
    if (n > SKELETON.fieldWords) add("L19", l.id, `碎片场写了 ${n} 个词 > ${SKELETON.fieldWords}，减小 top`);
  }

  const numbered = L.filter(
    (l) =>
      TEXTY.has(l.type) && !["date", "mark", "field"].includes(l.type) && (measured[l.id]?.digits ?? 0) > 0,
  );
  if (numbered.length > SKELETON.numbers)
    add(
      "L20",
      numbered.map((l) => l.id).join(","),
      `${numbered.map((l) => l.id).join("、")} 都有数字，只留人数一处`,
    );

  const field = L.find((l) => l.type === "field");
  const last = [...(input.recent ?? [])].sort((a, b) => b.name.localeCompare(a.name))[0];
  const today = field ? ((field.props.arrangement as string | undefined) ?? DEFAULT_ARRANGEMENT) : undefined;
  if (today && last?.arrangement === today)
    add("L21", field!.id, `上一期（${last.name}）也用了排法 ${today}，换一种`);
}
