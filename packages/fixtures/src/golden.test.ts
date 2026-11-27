import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { goldenCheck } from "./golden";

const file = (data: object) => {
  const f = join(mkdtempSync(join(tmpdir(), "golden-")), "golden.json");
  writeFileSync(f, JSON.stringify(data));
  return f;
};
const read = (f: string) => JSON.parse(readFileSync(f, "utf8"));

describe("goldenCheck", () => {
  it("guards unpublished drawings and re-records them on request", () => {
    const f = file({ "a@1": { hash: "x", frozen: false } });
    expect(goldenCheck(f, [{ id: "a@1", hash: "x" }], false)).toEqual([]);
    expect(goldenCheck(f, [{ id: "a@1", hash: "y" }], false)).toHaveLength(1);
    expect(
      goldenCheck(
        f,
        [
          { id: "a@1", hash: "y" },
          { id: "b@1", hash: "z" },
        ],
        true,
      ),
    ).toEqual([]);
    expect(read(f)).toEqual({ "a@1": { hash: "y", frozen: false }, "b@1": { hash: "z", frozen: false } });
    expect(goldenCheck(f, [{ id: "b@1", hash: "z" }], true)).toEqual([]);
    expect(Object.keys(read(f))).toEqual(["b@1"]);
  });

  it("locks frozen drawings even when re-recording", () => {
    const f = file({ "a@1": { hash: "x", frozen: false } });
    expect(goldenCheck(f, [{ id: "a@1", hash: "x", frozen: true }], true)).toEqual([]);
    expect(read(f)["a@1"]).toEqual({ hash: "x", frozen: true });
    expect(goldenCheck(f, [{ id: "a@1", hash: "y", frozen: true }], true)[0]).toMatch(/new version/);
    expect(read(f)["a@1"].hash).toBe("x");
    expect(goldenCheck(f, [{ id: "a@1", hash: "x" }], true)[0]).toMatch(/cannot be unfrozen/);
    expect(goldenCheck(f, [], true)[0]).toMatch(/cannot be removed/);
    expect(goldenCheck(f, [{ id: "c@1", hash: "x", frozen: true }], false)).toContainEqual(
      expect.stringMatching(/no drawing was recorded/),
    );
  });
});
