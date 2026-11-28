import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describeComposition } from "@sometimes/brief";
import { fromTemplate, type PresetTemplate, templateFrom } from "@sometimes/presets";
import { type CompositionInput, composition } from "@sometimes/spec";

/** pnpm preset:promote <date>: save an edition's layout, without the day's text, as a preset of the skill in `skill`. */
export function promote(date: string, opts: { editions: string; skill: string }): PresetTemplate {
  const { doc } = JSON.parse(readFileSync(resolve(opts.editions, date, "composition.json"), "utf8")) as {
    doc: CompositionInput;
  };
  const t = templateFrom(doc, {
    id: `ed-${date}`,
    name: `${date} 期`,
    note: describeComposition(doc),
    from: date,
  });
  composition.parse(fromTemplate(t).build({ question: "问", yi: "宜", ji: "忌", rareNote: "注", ink: "字" }));
  const dir = resolve(opts.skill, "presets");
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, `${t.id}.json`), `${JSON.stringify(t, null, 2)}\n`);
  return t;
}
