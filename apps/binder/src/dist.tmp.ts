import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { recentEntry } from "@sometimes/brief";
const dir = resolve(process.argv[2]!);
const rows = readdirSync(dir).filter((d) => /^\d{4}-/.test(d)).sort().map((d) => {
  const c = JSON.parse(readFileSync(resolve(dir, d, "composition.json"), "utf8"));
  const e = recentEntry(d, c.doc);
  return { d, src: c.source, hero: e.hero, date: e.dateStyle, arr: e.arrangement, theme: e.theme, bg: e.background, fonts: e.fonts!.join("+") };
});
for (const r of rows) console.log(Object.values(r).join("  "));
const keys = ["hero", "date", "arr", "theme", "bg", "fonts"] as const;
for (const k of keys) {
  const n: Record<string, number> = {};
  for (const r of rows) n[r[k]!] = (n[r[k]!] ?? 0) + 1;
  const rep = rows.filter((r, i) => i && r[k] === rows[i - 1]![k]).length;
  console.log(k, JSON.stringify(n), "consecutive repeats:", rep);
}
