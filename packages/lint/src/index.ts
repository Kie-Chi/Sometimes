import {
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
  measured: Record<string, { box: Box; fs?: number }>;
  /** Worst sampled contrast against the background per text layer, from the stage. */
  contrast: Record<string, number>;
  coverage: { missingKinds: string[]; lostChars: string[]; uncoveredContributors: string[] };
  hasSentences: boolean;
  /** Recent editions to compare layouts with (L7). */
  recent?: { name: string; fingerprint: string }[];
  similarityThreshold?: number;
}

export type Rule = "L1" | "L2" | "L3" | "L4" | "L5" | "L6" | "L7" | "L8";
export interface Issue {
  rule: Rule;
  layer: string;
  detail: string;
}

export const RULES: [Rule, string][] = [
  ["L1", "必需组件齐全"],
  ["L2", "画布内、边距 ≥ 24、不溢出"],
  ["L3", "文字组件互不重叠"],
  ["L4", "字号 ≥ 20、文字旋转 ≤ 8°"],
  ["L5", "文字对比度 ≥ 4.5"],
  ["L6", "图层 ≤ 16、field ≤ 3、custom ≤ 2"],
  ["L7", "与近 7 期不雷同"],
  ["L8", "每种碎片都有位置"],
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

/** Lint rules L1–L8 (01 FR-CP-5) over a rendered composition. */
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
  for (const t of T.filter((l) => l.type !== "ink" && l.type !== "hours"))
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
  const kindName: Record<string, string> = { words: "词", glyphs: "手写字", micro: "句子" };
  for (const k of input.coverage.missingKinds)
    add("L8", "-", `今天有${kindName[k] ?? k}，但没有任何碎片场承载`);
  if (input.coverage.lostChars.length)
    add("L8", "-", `手写的「${input.coverage.lostChars.join("」「")}」没有图层承载`);
  if (input.coverage.uncoveredContributors.length)
    add("L8", "-", `${input.coverage.uncoveredContributors.length} 位作者在页上没有任何碎片`);

  return {
    ok: issues.length === 0,
    issues,
    checks: RULES.map(([rule, label]) => ({ rule, label, pass: !issues.some((i) => i.rule === rule) })),
    maxSimilarity,
    similarTo,
  };
}
