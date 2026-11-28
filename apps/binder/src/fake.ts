import { recentEntry } from "@sometimes/brief";
import { type AssistantMessage, type ChatModel, call, maxSimilarity, say } from "@sometimes/composer";
import { SIMILARITY_THRESHOLD } from "@sometimes/lint";
import { type Preset, presetsFor } from "@sometimes/presets";
import { createRandom } from "@sometimes/seed";
import type { Brief, CompositionInput } from "@sometimes/spec";

type Box = [number, number, number, number] | { grid: [number, number, number, number] };

/** Mirror a layout left-right (900px canvas, 30 grid columns). */
export function mirror(doc: CompositionInput): CompositionInput {
  const flip = (b: Box): Box =>
    Array.isArray(b)
      ? [900 - b[0] - b[2], b[1], b[2], b[3]]
      : { grid: [30 - b.grid[0] - b.grid[2], ...b.grid.slice(1)] as never };
  return { ...doc, layers: doc.layers.map((l) => ({ ...l, box: flip(l.box as Box) })) } as CompositionInput;
}

/** Preset layouts and their mirror images, unlike recent editions first, in seeded order. */
export function candidates(presets: Preset[], brief: Brief): CompositionInput[] {
  const text = { ...brief.editor, ink: brief.inks[0]?.char };
  const docs = presetsFor(presets, text).flatMap((p) => {
    const d = p.build(text);
    return [d, mirror(d)];
  });
  // Stale too, as the layout skill asks: the last edition's arrangement (L21), a hero used on both
  // of the last two editions, and the last edition's theme with its background.
  const s = brief.signals;
  const last = brief.recent[0];
  const isStale = (doc: CompositionInput) => {
    const u = recentEntry("", doc);
    return (
      u.arrangement === s.recentArrangements[0] ||
      (u.hero === s.recentHeroes[0] && u.hero === s.recentHeroes[1]) ||
      (!!last && u.theme === last.theme && u.background === last.background)
    );
  };
  const scored = docs.map((doc) => ({ doc, sim: isStale(doc) ? 1 : maxSimilarity(doc, brief.recent).value }));
  const fresh = scored.filter((s) => s.sim <= SIMILARITY_THRESHOLD).map((s) => s.doc);
  const stale = scored
    .filter((s) => s.sim > SIMILARITY_THRESHOLD)
    .sort((a, b) => a.sim - b.sim)
    .map((s) => s.doc);
  return [...createRandom(brief.edition.seed).fork("fake-editor").shuffle(fresh), ...stale];
}

/** Headline step: two whole sentences by different people, chosen by a hash of the list. */
function fakeHeadline(list: string): AssistantMessage {
  const rows = list
    .split("\n")
    .map((l) => l.split("｜"))
    .filter((r) => r.length === 3)
    .map(([src, who, text]) => ({ src: src!, who: who!, text: text!.replace(/[\p{P}\s]+$/u, "") }));
  const r = createRandom(list).fork("fake-headline");
  for (let i = 0; i < 50; i++) {
    const [a, b] = r.shuffle(rows);
    if (a && b && a.who !== b.who && a.text !== b.text && [...(a.text + b.text)].length <= 36)
      return say(JSON.stringify({ pieces: [a, b].map(({ src, text }) => ({ src, text })) }));
  }
  return say("{}");
}

/**
 * Scripted editor for simulation (M2, no real model): reads the brief, tries preset layouts unlike
 * recent editions (previewing within budget) and submits the first one that passes lint.
 */
export function fakeEditor(presets: Preset[]): ChatModel {
  return async (req) => {
    if (req.json) {
      const user = req.messages.find((m) => m.role === "user");
      const text = typeof user?.content === "string" ? user.content : "";
      return fakeHeadline(text.slice(text.indexOf("\n") + 1));
    }
    const names = new Map<string, string>();
    for (const m of req.messages)
      if (m.role === "assistant") for (const tc of m.tool_calls ?? []) names.set(tc.id, tc.function.name);
    const results = req.messages.flatMap((m) =>
      m.role === "tool" ? [{ tool: names.get(m.tool_call_id), out: JSON.parse(m.content) }] : [],
    );
    const briefOut = results.find((r) => r.tool === "get_brief");
    if (!briefOut) return call("get_brief");
    const brief = briefOut.out as Brief;
    const tries = results.filter((r) => r.tool === "try_layout");
    if (tries.at(-1)?.out.ok) return call("submit");
    const list = candidates(presets, brief);
    const k = tries.length;
    if (k >= brief.guide.rounds || k >= list.length) return say("今天排不出来，交给兜底。");
    return call("try_layout", { doc: list[k], preview: k < brief.guide.previews });
  };
}
