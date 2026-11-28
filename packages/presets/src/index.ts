import { type CompositionInput, composition } from "@sometimes/spec";

export { fillGuide, GUIDE_VALUES, type LayoutSkill, parseEditor, parseSkill } from "./skill";

export interface EditorText {
  question: string;
  yi: string;
  ji: string;
  rareNote: string;
  /** Today's most handwritten character (brief.inks[0]), if any: presets drawing an ink need it. */
  ink?: string;
}

export interface Preset {
  id: string;
  name: string;
  /** One-line design rationale, also shown to the composer as an example. */
  note: string;
  /** Draws today's handwritten character ({{ink}}): usable only on days that have one. */
  ink: boolean;
  build(t: EditorText): CompositionInput;
}

/** The presets usable with this text (ink presets need today's handwritten character). */
export function presetsFor(presets: Preset[], text: EditorText): Preset[] {
  return presets.filter((p) => !p.ink || !!text.ink);
}

/**
 * A preset as stored on disk (skills/<skill>/presets/<id>.json): a layout whose day-specific text is
 * written as {{question}}, {{yi}}, {{ji}}, {{rareNote}} and {{ink}} (an ink layer's character).
 */
export interface PresetTemplate {
  id: string;
  name: string;
  note: string;
  /** Edition the layout was promoted from (pnpm preset:promote); absent for hand-made presets. */
  from?: string;
  doc: CompositionInput;
}

const SLOT: Record<string, keyof EditorText> = { yi: "yi", ji: "ji", note: "rareNote" };
const SAMPLE: EditorText = { question: "问", yi: "宜", ji: "忌", rareNote: "注", ink: "字" };

/** Strip the day's text from an edition's layout so it can be reused as a preset (02 §5.2). */
export function templateFrom(doc: CompositionInput, meta: Omit<PresetTemplate, "doc">): PresetTemplate {
  const layers = doc.layers.flatMap((l) => {
    const props = { ...(("props" in l ? l.props : {}) as Record<string, unknown>) };
    if (l.type === "question") props.text = "{{question}}";
    else if (l.type === "ink") props.char = "{{ink}}";
    else if (l.type === "text") {
      const slot = SLOT[props.role as string];
      if (!slot) return []; // free labels are the day's words; drop them
      props.text = `{{${slot}}}`;
    }
    return [{ ...l, props }];
  });
  return { ...meta, doc: { ...doc, layers } as CompositionInput };
}

/** A preset that fills a template with the day's editor text. */
export function fromTemplate(t: PresetTemplate): Preset {
  const body = JSON.stringify(t.doc);
  const ink = body.includes("{{ink}}");
  return {
    id: t.id,
    name: t.name,
    note: t.note,
    ink,
    build: (text) => {
      if (ink && !text.ink) throw new Error(`preset ${t.id} needs today's handwritten character`);
      return JSON.parse(
        body.replace(/\{\{(question|yi|ji|rareNote|ink)\}\}/g, (_, k: keyof EditorText) =>
          JSON.stringify(text[k]).slice(1, -1),
        ),
      ) as CompositionInput;
    },
  };
}

/** Check a template read from disk and turn it into a preset; `source` names it in errors. */
export function presetFromJson(raw: unknown, source: string): Preset {
  const t = raw as Partial<PresetTemplate>;
  for (const k of ["id", "name", "note"] as const)
    if (typeof t?.[k] !== "string" || !t[k]) throw new Error(`${source}: missing "${k}"`);
  const preset = fromTemplate(t as PresetTemplate);
  const r = composition.safeParse(preset.build(SAMPLE));
  if (!r.success) throw new Error(`${source}: invalid layout: ${r.error.issues[0]?.message}`);
  return preset;
}

/** Presets in a stable order (by id), rejecting duplicate ids. */
export function presetList(entries: [source: string, raw: unknown][]): Preset[] {
  const seen = new Map<string, string>();
  return entries
    .map(([source, raw]) => {
      const p = presetFromJson(raw, source);
      const other = seen.get(p.id);
      if (other) throw new Error(`${source}: preset id "${p.id}" already used by ${other}`);
      seen.set(p.id, source);
      return p;
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
