/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

/** Built by the test script (vite build) before the tests run. */
const dist = (f: string) => readFileSync(resolve(import.meta.dirname, "../dist", f));

describe("embed bundle", () => {
  it("stays within NFR-1 (35 KB gzip) and carries no font data", () => {
    const js = dist("sometimes.js");
    expect(gzipSync(js).length).toBeLessThanOrEqual(35 * 1024);
    // Fonts are per-edition subsets fetched beside the spec, never inlined.
    expect(js.toString("utf8")).not.toMatch(/data:font|wOF2|application\/font/);
  });
});
