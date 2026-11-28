import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { addDays } from "@sometimes/almanac";
import { type ChatModel, createModel, type ModelUsage } from "@sometimes/composer";
import { DATE, makeDataset } from "@sometimes/fixtures";
import { SIMILARITY_THRESHOLD } from "@sometimes/lint";
import { loadSkill, SKILL_DIR } from "@sometimes/presets/node";
import { type BindSummary, bindEdition } from "./bind";
import { fakeEditor } from "./fake";
import { FONT_DIR, fetchFonts } from "./fonts";
import { promote } from "./library";
import { piModel } from "./pi-model";
import { openStage, renderSpec } from "./stage";
import { usedOf, variety } from "./variety";

/**
 * Simulated binder (M2). The real model is configured by SOMETIMES_LLM_* (read from .env);
 * SOMETIMES_LLM_API=pi relays through pi's configured providers and keys. --fake
 * uses the scripted editor instead.
 *   bind     [--date 2026-11-27] [--n 300] [--fake] [--dir out/editions] [--skill dir]
 *   simulate [--days 14] [--from 2026-11-27] [--n 300] [--fake] [--dir out/editions] [--skill dir]
 *   promote  <date> [--dir out/editions] [--skill dir]
 * --skill is the layout skill directory, SKILL.md plus presets/ (default: skills/layout-editor).
 *   render   <spec.json> [--out out/render/<dir>.png]
 *   fonts    fetch the registered font files (sha256-checked) into SOMETIMES_FONT_DIR (default fonts/)
 * `render` redraws a stored page spec, e.g. examples/editions/<date>/spec.json, with no model.
 */
const [cmd = "bind", ...rest] = process.argv.slice(2);
const arg = (name: string, d: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 && rest[i + 1] ? rest[i + 1]! : d;
};
const flag = (name: string) => rest.includes(`--${name}`);
const cwd = process.env.INIT_CWD ?? process.cwd();
const dir = resolve(cwd, arg("dir", resolve(import.meta.dirname, "../../../out/editions")));
const skillDir = resolve(cwd, arg("skill", SKILL_DIR));

if (cmd === "promote") {
  const date = rest.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? arg("date", "");
  if (!date) throw new Error("usage: promote <date>");
  const t = promote(date, { editions: dir, skill: skillDir });
  console.log(`promoted ${date} as preset ${t.id}: ${t.note}`);
  process.exit(0);
}

if (cmd === "fonts") {
  const got = await fetchFonts(FONT_DIR, undefined, console.log);
  console.log(got.length ? `fetched ${got.join(", ")} into ${FONT_DIR}` : `all fonts present in ${FONT_DIR}`);
  process.exit(0);
}

if (cmd === "render") {
  const file = rest.find((a) => a.endsWith(".json"));
  if (!file) throw new Error("usage: render <spec.json> [--out file.png]");
  const src = resolve(cwd, file);
  const out = resolve(cwd, arg("out", `out/render/${basename(dirname(src))}.png`));
  const stage = await openStage();
  try {
    const png = await renderSpec(stage, JSON.parse(readFileSync(src, "utf8")), dirname(src));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, png);
    console.log(`rendered ${out}`);
  } finally {
    await stage.close();
  }
  process.exit(0);
}

try {
  process.loadEnvFile(new URL("../../../.env", import.meta.url));
} catch {
  // Environment variables may also come from the shell.
}
const skill = loadSkill(skillDir);
const usage: ModelUsage[] = [];
const fake = flag("fake");
const model: ChatModel = fake
  ? fakeEditor(skill.presets)
  : process.env.SOMETIMES_LLM_API === "pi"
    ? await piModel(process.env, (u) => usage.push(u))
    : createModel(process.env, (u) => usage.push(u));
const n = Number(arg("n", "300"));
const dates =
  cmd === "simulate"
    ? Array.from({ length: Number(arg("days", "14")) }, (_, i) => addDays(arg("from", DATE), i))
    : [arg("date", DATE)];

const stage = await openStage();
const results: (BindSummary & { calls: number; tokens: number })[] = [];
try {
  for (const date of dates) {
    const before = usage.length;
    const s = await bindEdition({
      date,
      n,
      dataset: makeDataset(n, { date }),
      model,
      stage,
      dir,
      skill,
      log: (m) => console.log(`[${date}] ${m}`),
    });
    const u = usage.slice(before);
    const tokens = u.reduce((a, x) => a + (x.promptTokens ?? 0) + (x.completionTokens ?? 0), 0);
    results.push({ ...s, calls: u.length, tokens });
    console.log(
      `[${date}] ${s.source}${s.presetId ? `(${s.presetId})` : ""} rounds=${s.rounds} previews=${s.previews} ok=${s.ok} sim=${s.maxSimilarity.toFixed(2)}${fake ? "" : ` calls=${u.length} tokens=${tokens}`} ${(s.ms / 1000).toFixed(0)}s${s.reason ? ` reason=${s.reason}` : ""}`,
    );
    s.issuesPerRound.forEach((iss, i) => {
      console.log(`   round ${i + 1}: ${iss.length ? iss.join(" | ") : "ok"}`);
    });
  }
} finally {
  await stage.close();
}

if (cmd === "simulate") {
  const agent = results.filter((r) => r.source === "agent").length;
  const l7 = results.filter((r) => r.maxSimilarity > SIMILARITY_THRESHOLD).map((r) => r.date);
  const used = results.map((r) =>
    usedOf(JSON.parse(readFileSync(resolve(dir, r.date, "composition.json"), "utf8")).doc),
  );
  const report = {
    model: fake ? "fake" : (process.env.SOMETIMES_LLM_MODEL ?? ""),
    api: fake ? "fake" : process.env.SOMETIMES_LLM_API || "chat",
    from: dates[0],
    days: results.length,
    agent,
    agentRate: agent / results.length,
    fallback: results.length - agent,
    published: results.filter((r) => r.ok).length,
    l7: {
      threshold: SIMILARITY_THRESHOLD,
      max: Math.max(...results.map((r) => r.maxSimilarity)),
      violations: l7,
    },
    variety: variety(used),
    editions: results.map((r, i) => ({ ...r, used: used[i], png: `${r.date}/story.png` })),
  };
  writeFileSync(resolve(dir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    `\n${report.model}: agent ${agent}/${results.length} (${(report.agentRate * 100).toFixed(0)}%), fallback ${report.fallback}, lint ok ${report.published}/${results.length}, L7 max ${report.l7.max.toFixed(2)}, L7 violations ${l7.length}\nrepeats ${Object.entries(
      report.variety,
    )
      .map(([k, v]) => `${k} ${v.repeats} (run ${v.longestRun})`)
      .join(", ")}\nreport: ${resolve(dir, "report.json")}`,
  );
}
