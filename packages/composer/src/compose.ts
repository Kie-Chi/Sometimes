import type { EditorText, Preset } from "@sometimes/presets";
import { allowAllImages, type ImageModerator, processCustom } from "@sometimes/sanitize";
import { createRandom } from "@sometimes/seed";
import {
  type Brief,
  CANVAS,
  type CompositionInput,
  composition,
  GRID,
  IRREGULAR_MASKS,
  LIMITS,
  listComponents,
  resolveBox,
  type TryLayoutResultData,
  toolDefinitions,
} from "@sometimes/spec";
import { pickFallback } from "./fallback";
import type { ChatMessage, ChatModel } from "./model";

type Issue = { rule: string; layer: string; detail: string };

/** Result of rendering and linting one composition on the stage. */
export interface LayoutRun {
  ok: boolean;
  issues: Issue[];
  metrics?: Record<string, unknown>;
  /** Annotated JPEG (data URL), only when a preview was asked for. */
  preview?: string;
  /** The assembled stage input, kept for the published spec. */
  stage?: unknown;
}

/** Renders on the real stage (Playwright in the binder; a stub in tests). Lint, including L7, happens there. */
export interface LayoutRunner {
  run(
    doc: CompositionInput,
    opts: { preview: boolean; customSrc: Record<string, string> },
  ): Promise<LayoutRun>;
}

/**
 * Sanitize, rasterize and moderate every custom graphic of a composition (05 S5/S6).
 * Returns image URLs by layer id ("background" for a custom background) and the problems found.
 */
export async function prepareCustoms(doc: CompositionInput, moderate: ImageModerator = allowAllImages) {
  const c = composition.parse(doc);
  const customSrc: Record<string, string> = {};
  const issues: Issue[] = [];
  const jobs: { id: string; svg: string; width: number }[] = c.layers.flatMap((l) =>
    l.type === "custom" && "svg" in l ? [{ id: l.id, svg: l.svg, width: resolveBox(l.box)[2] * 2 }] : [],
  );
  if (c.background.generator === "custom")
    jobs.push({ id: "background", svg: c.background.svg, width: CANVAS.w * 2 });
  for (const j of jobs) {
    const res = await processCustom(j.svg, Math.min(1800, j.width), moderate);
    if (res.ok) customSrc[j.id] = res.dataUrl;
    else for (const detail of res.issues) issues.push({ rule: "S5", layer: j.id, detail });
  }
  return { customSrc, issues };
}

export interface TurnLog {
  turn: number;
  reply: { content: string | null; tool_calls?: unknown };
  results: { tool: string; args: unknown; result: unknown }[];
}

export interface ComposeOptions {
  model: ChatModel;
  brief: Brief;
  runner: LayoutRunner;
  presets: Preset[];
  moderateImage?: ImageModerator;
  /** Upper bound on model calls, so a confused model cannot loop forever. */
  maxTurns?: number;
}

export interface ComposeResult {
  submitted: boolean;
  doc?: CompositionInput;
  run?: LayoutRun;
  rounds: number;
  previews: number;
  turns: TurnLog[];
  reason?: string;
}

const placeholder: EditorText = {
  question: "（明日一问）",
  yi: "（宜）",
  ji: "（忌）",
  rareNote: "（冷词注）",
};

/** Three example presets for the prompt and list_components, avoiding recently used ones. */
export function examplePresets(presets: Preset[], brief: Brief): Preset[] {
  const used = new Set(brief.recent.map((r) => r.preset));
  const r = createRandom(brief.edition.seed).fork("examples");
  const fresh = presets.filter((p) => !used.has(p.id));
  return [...r.shuffle(fresh), ...r.shuffle(presets.filter((p) => used.has(p.id)))].slice(0, 3);
}

export function systemPrompt(brief: Brief, examples: Preset[]): string {
  return [
    `你是「有时」编辑部的美编。每天用组件目录里的组件，为当天的集体日历编排一页 ${CANVAS.w}×${CANVAS.h} 的版面。`,
    `版式守则：${brief.guide.style}`,
    `必需组件：${brief.guide.required.join("、")}。校验规则：${brief.guide.rules.join("；")}。`,
    `流程：先 get_brief、list_components；然后 try_layout（最多 ${brief.guide.rounds} 轮，其中最多 ${brief.guide.previews} 轮可设 preview 看图）；根据 issues 修改；ok 之后调用 submit。`,
    `custom 只能是不含文字的 SVG 图形（不能有 text、image、use、foreignObject、脚本、外链）。field 的 irregularity 只对 mask ${IRREGULAR_MASKS.map((m) => `"${m}"`).join("、")} 有效，其他 mask 不要写这个参数。box 可以用像素 [x,y,w,h] 或网格 {grid:[c,r,w,h]}（每格 ${GRID.cell}px）。`,
    "示例：",
    ...examples.map((p) => `- ${p.name}：${p.note}\n${JSON.stringify(p.build(placeholder))}`),
  ].join("\n");
}

/**
 * The composer loop (02 §5.1): the model calls get_brief, list_components, try_layout and submit.
 * Budgets are enforced here: 4 rounds, 3 previews, and submit only after an ok round.
 */
export async function compose(opts: ComposeOptions): Promise<ComposeResult> {
  const { model, brief, runner, moderateImage, maxTurns = 16 } = opts;
  const examples = examplePresets(opts.presets, brief);
  const tools = toolDefinitions();
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt(brief, examples) },
    { role: "user", content: `请为 ${brief.edition.date}（第 ${brief.edition.no} 期）编排今天的页面。` },
  ];
  const state = {
    rounds: 0,
    previews: 0,
    last: undefined as { doc: CompositionInput; run: LayoutRun } | undefined,
  };
  const turns: TurnLog[] = [];
  const result = (submitted: boolean, reason?: string): ComposeResult => ({
    submitted,
    ...(submitted && state.last ? { doc: state.last.doc, run: state.last.run } : {}),
    rounds: state.rounds,
    previews: state.previews,
    turns,
    ...(reason ? { reason } : {}),
  });

  async function tryLayout(args: unknown): Promise<{ data: TryLayoutResultData; image?: string }> {
    const base = () => ({
      previewsLeft: LIMITS.previews - state.previews,
      roundsLeft: LIMITS.composeRounds - state.rounds,
    });
    if (state.rounds >= LIMITS.composeRounds)
      return { data: { ok: false, issues: [], error: "ROUNDS_EXHAUSTED", ...base() } };
    state.rounds++;
    state.last = undefined;
    const a = (args ?? {}) as { doc?: unknown; preview?: unknown };
    const parsed = composition.safeParse(a.doc);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({
        rule: "schema",
        layer: i.path.join("."),
        detail: i.message,
      }));
      return { data: { ok: false, issues, error: "INVALID_DOC", ...base() } };
    }
    const doc = a.doc as CompositionInput;
    const { customSrc, issues } = await prepareCustoms(doc, moderateImage);
    if (issues.length) return { data: { ok: false, issues, ...base() } };
    const wants = a.preview === true;
    const allowed = wants && state.previews < LIMITS.previews;
    if (allowed) state.previews++;
    const run = await runner.run(doc, { preview: allowed, customSrc });
    if (run.ok) state.last = { doc, run };
    return {
      data: {
        ok: run.ok,
        issues: run.issues,
        ...(run.metrics ? { metrics: run.metrics } : {}),
        ...base(),
        ...(wants && !allowed ? { error: "PREVIEW_EXHAUSTED" as const } : {}),
      },
      ...(allowed && run.preview ? { image: run.preview } : {}),
    };
  }

  for (let turn = 1; turn <= maxTurns; turn++) {
    const reply = await model({ messages, tools });
    messages.push(reply);
    const log: TurnLog = {
      turn,
      reply: { content: reply.content, tool_calls: reply.tool_calls },
      results: [],
    };
    turns.push(log);
    if (!reply.tool_calls?.length) return result(false, "model stopped without submitting");
    const images: string[] = [];
    let submitted = false;
    for (const tc of reply.tool_calls) {
      let args: unknown = {};
      let out: unknown;
      try {
        args = JSON.parse(tc.function.arguments || "{}");
      } catch {
        args = undefined;
      }
      switch (tc.function.name) {
        case "get_brief":
          out = brief;
          break;
        case "list_components":
          out = {
            ...listComponents(),
            examples: examples.map((p) => ({ id: p.id, name: p.name, note: p.note })),
          };
          break;
        case "try_layout": {
          const r = await tryLayout(args);
          out = r.data;
          if (r.image) images.push(r.image);
          break;
        }
        case "submit":
          out = state.last ? { ok: true } : { ok: false, error: state.rounds ? "NOT_OK" : "NO_LAYOUT" };
          submitted = !!state.last;
          break;
        default:
          out = { error: `unknown tool ${tc.function.name}` };
      }
      log.results.push({ tool: tc.function.name, args, result: out });
      messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(out) });
    }
    if (submitted) return result(true);
    for (const url of images)
      messages.push({
        role: "user",
        content: [
          { type: "text", text: `第 ${state.rounds} 轮 try_layout 的预览图（叠加了图层框和 id）。` },
          { type: "image_url", image_url: { url } },
        ],
      });
    if (state.rounds >= LIMITS.composeRounds && !state.last) return result(false, "rounds exhausted");
  }
  return result(false, "turn limit reached");
}

export interface BindResult extends ComposeResult {
  source: "agent" | "preset";
  presetId?: string;
  final: { doc: CompositionInput; run: LayoutRun };
  /** Rasterized custom graphics of the final layout. */
  customSrc: Record<string, string>;
}

/** Compose with the model; if it does not submit, publish a preset unlike recent editions (FR-CP-6). */
export async function composeOrFallback(opts: ComposeOptions): Promise<BindResult> {
  const res = await compose(opts);
  if (res.submitted && res.doc && res.run) {
    const { customSrc } = await prepareCustoms(res.doc, opts.moderateImage);
    return { ...res, source: "agent", final: { doc: res.doc, run: res.run }, customSrc };
  }
  const fb = pickFallback(opts.presets, opts.brief.recent, opts.brief.edition.seed, opts.brief.editor);
  const { customSrc } = await prepareCustoms(fb.doc, opts.moderateImage);
  const run = await opts.runner.run(fb.doc, { preview: false, customSrc });
  return { ...res, source: "preset", presetId: fb.preset.id, final: { doc: fb.doc, run }, customSrc };
}
