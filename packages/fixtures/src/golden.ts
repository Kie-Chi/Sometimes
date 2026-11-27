import { existsSync, readFileSync, writeFileSync } from "node:fs";

/** One registry entry's drawing, as a short pixel hash. */
export interface GoldenEntry {
  id: string;
  /** Published: its drawing may never change again (a change becomes a new `@n` id). */
  frozen?: boolean | undefined;
  hash: string;
}

type Record_ = Record<string, { hash: string; frozen: boolean }>;

/**
 * Compare drawings with the hashes recorded in `file` and return the problems (empty: all good).
 * Unpublished entries are guarded against accidental change and re-recorded with UPDATE_GOLDEN=1;
 * frozen entries are locked: never re-recorded, never removed, never unfrozen.
 */
export function goldenCheck(
  file: string,
  entries: GoldenEntry[],
  update = process.env.UPDATE_GOLDEN === "1",
): string[] {
  const golden: Record_ = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const problems: string[] = [];
  const ids = new Set(entries.map((e) => e.id));
  for (const e of entries) {
    const rec = golden[e.id];
    if (rec?.frozen && !e.frozen) problems.push(`${e.id} was published (frozen) and cannot be unfrozen`);
    else if (e.frozen) {
      if (!rec) problems.push(`${e.id} is frozen but no drawing was recorded before publishing`);
      else if (rec.hash !== e.hash)
        problems.push(`${e.id} is published and draws differently: add the change as a new version`);
      else rec.frozen = true;
    } else if (update) golden[e.id] = { hash: e.hash, frozen: false };
    else if (!rec) problems.push(`record ${e.id}: UPDATE_GOLDEN=1`);
    else if (rec.hash !== e.hash)
      problems.push(
        `${e.id} draws differently; if intended (not published yet), re-record with UPDATE_GOLDEN=1`,
      );
  }
  for (const [id, rec] of Object.entries(golden))
    if (ids.has(id)) continue;
    else if (rec.frozen) problems.push(`${id} was published and cannot be removed`);
    else if (update) delete golden[id];
    else problems.push(`${id} is no longer registered: re-record with UPDATE_GOLDEN=1`);
  if (update) {
    const sorted = Object.fromEntries(
      Object.entries(golden).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
    writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
  }
  return problems;
}
