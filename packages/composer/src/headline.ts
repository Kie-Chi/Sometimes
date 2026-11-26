import { createRandom } from "@sometimes/seed";
import { headlinePick, LIMITS } from "@sometimes/spec";
import type { ChatMessage, ChatModel } from "./model";

export interface Sentence {
  id: string;
  contributor: string;
  text: string;
}
export interface HeadlinePiece {
  text: string;
  src: string;
}

/** Text moderation (S3/S4). M2 allows everything; M3 plugs in the cloud service. */
export type TextModerator = (text: string) => Promise<{ pass: boolean; reason?: string }>;
export const allowAllText: TextModerator = async () => ({ pass: true });

/** Only leading and trailing punctuation may be dropped from a piece (FR-CL-7). */
export const trimPunct = (s: string) => s.replace(/^[\p{P}\p{Z}\s]+|[\p{P}\p{Z}\s]+$/gu, "");

/** Check a headline pick: verbatim substrings, distinct contributors, at most 40 characters (FR-CL-7/8). */
export function checkHeadline(
  raw: unknown,
  sentences: Sentence[],
): { pieces: HeadlinePiece[]; problems: string[] } {
  const parsed = headlinePick.safeParse(raw);
  if (!parsed.success)
    return { pieces: [], problems: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
  const byId = new Map(sentences.map((s) => [s.id, s]));
  const problems: string[] = [];
  const pieces = parsed.data.pieces.map((p) => ({ src: p.src, text: trimPunct(p.text) }));
  const people = new Set<string>();
  for (const p of pieces) {
    const s = byId.get(p.src);
    if (!s) problems.push(`${p.src}: no such sentence`);
    else {
      if (!p.text || !s.text.includes(p.text))
        problems.push(`${p.src}: 「${p.text}」 is not a verbatim part of the sentence`);
      if (people.has(s.contributor)) problems.push(`${p.src}: same contributor as another piece`);
      people.add(s.contributor);
    }
  }
  const len = [...pieces.map((p) => p.text).join("")].length;
  if (len > LIMITS.headlineChars) problems.push(`too long: ${len} > ${LIMITS.headlineChars}`);
  return { pieces, problems };
}

const SYSTEM = `你是「有时」编辑部的集句编辑。从今天的投稿句子中选 2–4 段，拼成一句有意思的话。
规则：每段必须是某一句原话中连续的一段（可以去掉首尾标点，不能改字）；各段来自不同的人；总长不超过 40 字。
只输出 JSON：{"pieces":[{"src":"句子 id","text":"片段"}]}`;

export interface HeadlineResult {
  headline: HeadlinePiece[] | null;
  source: "model" | "fallback" | "none";
  log: { request: ChatMessage[]; reply: string | null; problems: string[] }[];
}

/**
 * Headline step (02 §5 step 4): ask the model, check the pick, retry once with the problems,
 * then fall back to one whole sentence chosen by seed.
 */
export async function pickHeadline(opts: {
  model: ChatModel;
  sentences: Sentence[];
  seed: string;
  moderate?: TextModerator;
  attempts?: number;
}): Promise<HeadlineResult> {
  const { model, sentences, seed, moderate = allowAllText, attempts = 2 } = opts;
  const log: HeadlineResult["log"] = [];
  if (!sentences.length) return { headline: null, source: "none", log };
  const list = sentences.map((s) => `${s.id}｜${s.contributor}｜${s.text}`).join("\n");
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM },
    { role: "user", content: `今天的句子（id｜作者｜原文）：\n${list}` },
  ];
  for (let a = 0; a < attempts; a++) {
    let reply: string | null = null;
    let problems: string[];
    try {
      reply = (await model({ messages, json: true })).content;
      const body = reply?.match(/\{[\s\S]*\}/)?.[0];
      if (!body) throw new Error("no JSON object");
      const json = JSON.parse(body);
      const checked = checkHeadline(json, sentences);
      problems = checked.problems;
      if (!problems.length) {
        const m = await moderate(checked.pieces.map((p) => p.text).join(""));
        if (m.pass) {
          log.push({ request: structuredClone(messages), reply, problems });
          return { headline: checked.pieces, source: "model", log };
        }
        problems = [`moderation: ${m.reason ?? "rejected"}`];
      }
    } catch (e) {
      problems = [`invalid reply: ${(e as Error).message}`];
    }
    log.push({ request: structuredClone(messages), reply, problems });
    messages.push(
      { role: "assistant", content: reply },
      { role: "user", content: `没有通过校验：${problems.join("；")}。请重选。` },
    );
  }
  const r = createRandom(seed).fork("headline");
  const fits = sentences
    .map((s) => ({ src: s.id, text: trimPunct(s.text) }))
    .filter((p) => p.text && [...p.text].length <= LIMITS.headlineChars);
  for (const p of r.shuffle(fits))
    if ((await moderate(p.text)).pass) return { headline: [p], source: "fallback", log };
  return { headline: null, source: "none", log };
}
