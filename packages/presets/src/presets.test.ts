import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composition } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { PRESETS } from "./bundled";
import { fromTemplate, templateFrom } from "./index";
import { loadPresets } from "./node";

const day = { question: "今天最想撤回的一句话？", yi: "早睡", ji: "熬夜", rareNote: "冷词「蘸水笔」" };
const next = { question: "明天想吃什么？", yi: "散步", ji: "加班", rareNote: '冷词"引号"' };
const presets = loadPresets();

describe("presets", () => {
  it("every preset builds a valid composition", () => {
    expect(presets.length).toBeGreaterThan(0);
    for (const p of presets) expect(composition.safeParse(p.build(day)).success, p.id).toBe(true);
  });

  it("bundles the same presets as the node loader", () => {
    expect(PRESETS.map((p) => p.id)).toEqual(presets.map((p) => p.id));
  });

  it("rejects broken and duplicate templates", () => {
    const dir = mkdtempSync(join(tmpdir(), "presets-"));
    writeFileSync(
      join(dir, "a.json"),
      JSON.stringify({ id: "x", name: "n", note: "n", doc: { layers: [] } }),
    );
    expect(() => loadPresets(dir)).toThrow(/a\.json: invalid layout/);
    const ok = { id: "x", name: "n", note: "n", doc: presets[0]!.build(day) };
    writeFileSync(join(dir, "a.json"), JSON.stringify(ok));
    writeFileSync(join(dir, "b.json"), JSON.stringify(ok));
    expect(() => loadPresets(dir)).toThrow(/already used/);
  });

  it("promoted templates drop the day's text and refill it", () => {
    const doc = presets.find((p) => p.build(day).layers.some((l) => l.type === "text"))!.build(day);
    doc.layers.push(
      { id: "lab", type: "text", box: [36, 1220, 300, 40], props: { role: "label", text: "今日限定" } },
      { id: "n", type: "stat", box: [400, 1220, 300, 40], props: { which: "contributors", label: "125 人" } },
    );
    const t = templateFrom(doc, { id: "promo", name: "n", note: "x", from: "2026-11-27" });
    const body = JSON.stringify(t);
    for (const s of [day.question, "今日限定", "125 人"]) expect(body).not.toContain(s);
    const built = fromTemplate(t).build(next);
    expect(composition.safeParse(built).success).toBe(true);
    const texts = built.layers.map((l) => ("props" in l ? (l.props as { text?: string }).text : undefined));
    expect(texts).toContain(next.question);
    expect(built.layers.some((l) => l.id === "lab")).toBe(false);
  });
});
