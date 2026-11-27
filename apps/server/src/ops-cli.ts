import { flipImages, openStage, type Stage } from "@sometimes/binder";
import { loadSkill } from "@sometimes/presets/node";
import { loadConfig } from "./config";
import { openDb } from "./db";
import { backfillFlips, closeReport, issueSite, openReports, revokeSite } from "./ops";
import { retract } from "./publish";
import { LocalStorage } from "./storage";

/**
 * Operations CLI (FR-OP-1..3):
 *   site:issue --name <name> --origin <https://a,https://b> [--show-name]
 *   site:revoke <siteId> [--note <text>]
 *   retract <date> <fragmentId> --note <text>
 *   reports
 *   report:close <reportId> [--note <text>]
 *   flips:backfill
 */
const [cmd, ...rest] = process.argv.slice(2);
const pos = rest.filter((a, i) => !a.startsWith("--") && !rest[i - 1]?.startsWith("--"));
const arg = (name: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};
const config = loadConfig();
const { db, client } = openDb(config.DATABASE_URL);
let stage: Stage | undefined;
try {
  if (cmd === "site:issue") {
    const name = arg("name");
    const origins = (arg("origin") ?? "").split(",").filter(Boolean);
    if (!name || !origins.length) throw new Error("usage: site:issue --name <name> --origin <origins>");
    console.log(await issueSite(db, { name, origins, showName: rest.includes("--show-name") }));
  } else if (cmd === "site:revoke") {
    await revokeSite(db, pos[0] ?? "", arg("note"));
    console.log(`revoked ${pos[0]}`);
  } else if (cmd === "retract") {
    const [date, id] = pos;
    const note = arg("note");
    if (!date || !id || !note) throw new Error("usage: retract <date> <fragmentId> --note <text>");
    const storage = new LocalStorage(config.STORAGE_DIR, config.CDN_BASE);
    const res = await retract(
      {
        db,
        storage,
        workDir: config.WORK_DIR,
        skill: loadSkill(config.LAYOUT_SKILL_DIR),
        stage: async () => (stage = await openStage()),
      },
      date,
      id,
      note,
    );
    console.log(`${date} is now r${res.revision}${res.ok ? "" : " (lint issues)"}`);
  } else if (cmd === "reports") {
    for (const r of await openReports(db))
      console.log(
        [r.id, r.at.toISOString(), r.editionDate, r.layer ?? "-", r.fragmentId ?? "-", r.reason].join("\t"),
      );
  } else if (cmd === "report:close") {
    await closeReport(db, pos[0] ?? "", arg("note"));
    console.log(`closed ${pos[0]}`);
  } else if (cmd === "flips:backfill") {
    const storage = new LocalStorage(config.STORAGE_DIR, config.CDN_BASE);
    const dates = await backfillFlips(db, storage, flipImages);
    console.log(dates.length ? `flip.jpg added for ${dates.join(", ")}` : "nothing to backfill");
  } else {
    throw new Error("commands: site:issue, site:revoke, retract, reports, report:close, flips:backfill");
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await stage?.close();
  await client.end();
}
