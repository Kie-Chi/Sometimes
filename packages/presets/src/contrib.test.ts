import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../../..");
const ROOTS = ["packages/", "apps/", "skills/", "docs/", "examples/"];

/** Repository paths quoted in `backticks`; a <placeholder> segment checks its parent directory. */
function quotedPaths(md: string): string[] {
  return [...md.matchAll(/`([^`\s]+)`/g)]
    .map((m) => m[1]!)
    .filter((p) => ROOTS.some((r) => p.startsWith(r)))
    .map((p) => p.split("/<")[0]!);
}

describe("skills/sometimes-contrib", () => {
  it("only cites paths that exist", () => {
    const md = readFileSync(resolve(ROOT, "skills/sometimes-contrib/SKILL.md"), "utf8");
    const paths = quotedPaths(md);
    expect(paths.length).toBeGreaterThan(10);
    expect(paths.filter((p) => !existsSync(resolve(ROOT, p)))).toEqual([]);
  });
});
