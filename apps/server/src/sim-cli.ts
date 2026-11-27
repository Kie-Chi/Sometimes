import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { openStage } from "@sometimes/binder";
import type { ModelUsage } from "@sometimes/composer";
import { loadSkill } from "@sometimes/presets/node";
import { loadConfig, loadDotEnv } from "./config";
import { editorModel } from "./model";
import { simulate } from "./sim";

/**
 * Virtual-clock run of the whole server (M3 acceptance):
 *   sim [--days 7] [--from 2026-11-27] [--n 120] [--dir out/sim]
 * The editor is SOMETIMES_LLM_API (default "fake"); the report goes to <dir>/report.json.
 */
const rest = process.argv.slice(2);
const arg = (name: string, d: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 && rest[i + 1] ? rest[i + 1]! : d;
};
loadDotEnv();
const dir = resolve(process.env.INIT_CWD ?? process.cwd(), arg("dir", "out/sim"));
mkdirSync(dir, { recursive: true });
const usage = { calls: 0, promptTokens: 0, completionTokens: 0, ms: 0 };
const onUsage = (u: ModelUsage) => {
  usage.calls++;
  usage.promptTokens += u.promptTokens ?? 0;
  usage.completionTokens += u.completionTokens ?? 0;
  usage.ms += u.ms;
};
const skill = loadSkill(loadConfig().LAYOUT_SKILL_DIR);
const { model, name } = await editorModel(process.env, skill.presets, onUsage);
const stage = await openStage();
try {
  const days = await simulate({
    days: Number(arg("days", "7")),
    from: arg("from", "2026-11-27"),
    perDay: Number(arg("n", "120")),
    model,
    modelName: name,
    skill,
    stage,
    workDir: dir,
    log: (m) => console.log(m),
  });
  writeFileSync(resolve(dir, "report.json"), `${JSON.stringify({ model: name, usage, days }, null, 2)}\n`);
  console.log(JSON.stringify({ model: name, usage }, null, 2));
  console.table(days);
} finally {
  await stage.close();
}
