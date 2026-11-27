import { type CompositionInput, composition } from "@sometimes/spec";

export { fillGuide, GUIDE_VALUES, type LayoutSkill, parseSkill } from "./skill";

export interface EditorText {
  question: string;
  yi: string;
  ji: string;
  rareNote: string;
}

export interface Preset {
  id: string;
  name: string;
  /** One-line design rationale, also shown to the composer as an example. */
  note: string;
  build(t: EditorText): CompositionInput;
}

/**
 * A preset as stored on disk (skills/<skill>/presets/<id>.json): a layout whose day-specific text is
 * written as {{question}}, {{yi}}, {{ji}} and {{rareNote}}.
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
const SAMPLE: EditorText = { question: "问", yi: "宜", ji: "忌", rareNote: "注" };

/** Strip the day's text from an edition's layout so it can be reused as a preset (02 §5.2). */
export function templateFrom(doc: CompositionInput, meta: Omit<PresetTemplate, "doc">): PresetTemplate {
  const layers = doc.layers.flatMap((l) => {
    const props = { ...(("props" in l ? l.props : {}) as Record<string, unknown>) };
    if (l.type === "question") props.text = "{{question}}";
    else if (l.type === "text") {
      const slot = SLOT[props.role as string];
      if (!slot) return []; // free labels are the day's words; drop them
      props.text = `{{${slot}}}`;
    } else if (l.type === "stat") delete props.label;
    return [{ ...l, props }];
  });
  return { ...meta, doc: { ...doc, layers } as CompositionInput };
}

/** A preset that fills a template with the day's editor text. */
export function fromTemplate(t: PresetTemplate): Preset {
  const body = JSON.stringify(t.doc);
  return {
    id: t.id,
    name: t.name,
    note: t.note,
    build: (text) =>
      JSON.parse(
        body.replace(/\{\{(question|yi|ji|rareNote)\}\}/g, (_, k: keyof EditorText) =>
          JSON.stringify(text[k]).slice(1, -1),
        ),
      ) as CompositionInput,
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
