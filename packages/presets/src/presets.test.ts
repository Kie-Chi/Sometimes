import { composition } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { fromTemplate, PRESETS, templateFrom } from "./index";

const day = { question: "今天最想撤回的一句话？", yi: "早睡", ji: "熬夜", rareNote: "冷词「蘸水笔」" };
const next = { question: "明天想吃什么？", yi: "散步", ji: "加班", rareNote: '冷词"引号"' };

describe("presets", () => {
  it("every preset builds a valid composition", () => {
    for (const p of PRESETS) expect(composition.safeParse(p.build(day)).success, p.id).toBe(true);
  });

  it("promoted templates drop the day's text and refill it", () => {
    const doc = PRESETS.find((p) => p.id === "ripple-cat")!.build(day);
    doc.layers.push(
      { id: "lab", type: "text", box: [36, 1220, 300, 40], props: { role: "label", text: "今日限定" } },
      { id: "n", type: "stat", box: [400, 1220, 300, 40], props: { which: "contributors", label: "125 人" } },
    );
    const t = templateFrom(doc, { id: "promo", name: "n", note: "x", from: "2026-11-27" });
    const body = JSON.stringify(t);
    for (const s of [day.question, day.yi, day.ji, "今日限定", "125 人"]) expect(body).not.toContain(s);
    const built = fromTemplate(t).build(next);
    expect(composition.safeParse(built).success).toBe(true);
    const texts = built.layers.map((l) => ("props" in l ? (l.props as { text?: string }).text : undefined));
    expect(texts).toContain(next.question);
    expect(texts).toContain(next.yi);
    expect(built.layers.some((l) => l.id === "lab")).toBe(false);
  });
});
