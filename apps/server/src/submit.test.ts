import { encode } from "@sometimes/strokes";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { editions, fragments, placements } from "./db/schema";
import { normalize, targetEdition } from "./intake";
import { moderateFragment } from "./moderate-job";
import { testApp } from "./test-app";

type T = Awaited<ReturnType<typeof testApp>>;
let t: T | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

const stroke = (x0: number) =>
  Array.from({ length: 12 }, (_, i) => ({ x: x0 + i * 8, y: 60 + i * 10, t: i * 30, p: 128 }));
const cell = () => ({ v: 1, w: 256, h: 256, durationMs: 900, strokes: encode([stroke(40), stroke(120)]) });

describe("intake rules", () => {
  it("normalizes words and sentences and checks 01 §3.2 limits", () => {
    expect(normalize({ type: "word", text: "「ｍｏｏｎ」" })).toEqual({
      ok: true,
      value: { type: "word", text: "moon" },
    });
    expect(normalize({ type: "word", text: "九个字的词太长了吧" }).ok).toBe(false);
    expect(normalize({ type: "word", text: "a b" }).ok).toBe(false);
    expect(normalize({ type: "word", text: "12345" }).ok).toBe(false);
    expect(normalize({ type: "sentence", text: "加我微信聊" }).ok).toBe(false);
    expect(normalize({ type: "sentence", text: "看 www.a.com" }).ok).toBe(false);
    expect(normalize({ type: "sentence", text: "下班路上看见月亮。" }).ok).toBe(true);
  });

  it("assigns editions by sunset (BR-3) and to tomorrow on request (BR-3a)", () => {
    expect(targetEdition(new Date("2026-11-27T02:00:00Z"), false)).toBe("2026-11-27");
    // 17:30 Beijing, after the 16:51 sunset
    expect(targetEdition(new Date("2026-11-27T09:30:00Z"), false)).toBe("2026-11-28");
    expect(targetEdition(new Date("2026-11-27T02:00:00Z"), true)).toBe("2026-11-28");
  });
});

describe("POST /v1/fragments", () => {
  it("accepts the three types with 202 and queues review", async () => {
    t = await testApp();
    for (const body of [
      { type: "word", text: "困" },
      { type: "sentence", text: "下班路上看见月亮。" },
      { type: "handwriting", cells: [cell()] },
    ]) {
      const r = await t.post(body);
      expect(r.status).toBe(202);
      expect(await r.json()).toMatchObject({ edition: "2026-11-27", status: "pending_review" });
    }
    expect(t.jobs.sent.map((j) => j.name)).toEqual(["moderate", "moderate", "moderate"]);
    const next = await (await t.post({ type: "word", text: "雪", for: "next" })).json();
    expect(next.edition).toBe("2026-11-28");
  });

  it("refuses bad input (400), bad site or origin (403) and blocked words (422)", async () => {
    t = await testApp({ moderation: { blocked: (s) => s.includes("坏") } });
    expect((await t.post({ type: "word", text: "" })).status).toBe(400);
    expect((await t.post({ type: "poem", text: "x" })).status).toBe(400);
    expect((await t.post({ type: "handwriting", cells: [] })).status).toBe(400);
    expect((await t.post({ type: "word", text: "困" }, "short")).status).toBe(400);
    expect(
      (await t.post({ type: "word", text: "困" }, undefined, { Origin: "https://evil.example" })).status,
    ).toBe(403);
    expect((await t.post({ type: "word", text: "困" }, undefined, { "X-Site-Key": "pk_nope" })).status).toBe(
      403,
    );
    const r = await t.post({ type: "word", text: "坏词" });
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "REJECTED", message: "REJECTED" } });
  });

  it("counts a repeated word once (BR-8) and enforces the quota (BR-6, 409)", async () => {
    t = await testApp();
    const a = await (await t.post({ type: "word", text: "困" })).json();
    const b = await (await t.post({ type: "word", text: "困" })).json();
    expect(b.receiptId).toBe(a.receiptId);
    for (const w of ["一", "二", "三", "四"])
      expect((await t.post({ type: "word", text: w })).status).toBe(202);
    const over = await t.post({ type: "word", text: "五" });
    expect(over.status).toBe(409);
    expect((await over.json()).error.code).toBe("QUOTA_EXCEEDED");
    expect((await t.post({ type: "word", text: "五" }, "device-0002")).status).toBe(202);
  });

  it("rate limits per device with Retry-After (429)", async () => {
    t = await testApp({ limits: { device: 2, ip: 100, site: 100 } });
    expect((await t.post({ type: "word", text: "一" })).status).toBe(202);
    expect((await t.post({ type: "word", text: "二" })).status).toBe(202);
    const r = await t.post({ type: "word", text: "三" });
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});

describe("delete, review and receipts", () => {
  it("deletes own unsealed fragments only", async () => {
    t = await testApp();
    const { receiptId } = await (await t.post({ type: "word", text: "困" })).json();
    const del = (device: string) =>
      t!.app.request(`/v1/fragments/${receiptId}`, { method: "DELETE", headers: t!.headers(device) });
    expect((await del("device-9999")).status).toBe(404);
    t.clock.set("2026-11-27T09:00:00Z"); // after sunset: sealed
    expect((await del("device-0001")).status).toBe(409);
    t.clock.set("2026-11-27T03:00:00Z");
    expect((await del("device-0001")).status).toBe(204);
    expect(await (await t.app.request(`/v1/receipts?ids=${receiptId}`)).json()).toEqual([]);
  });

  it("moves receipts through pending_review → accepted/rejected → on_page", async () => {
    t = await testApp({ moderation: { text: async (s) => (s.includes("灰") ? "suspect" : "pass") } });
    const ok = (await (await t.post({ type: "sentence", text: "下班路上看见月亮。" })).json()).receiptId;
    const grey = (await (await t.post({ type: "sentence", text: "灰色地带的一句话" })).json()).receiptId;
    const ink = (await (await t.post({ type: "handwriting", cells: [cell()] })).json()).receiptId;
    const receipts = async (): Promise<Record<string, { status: string }>> =>
      Object.fromEntries(
        (
          (await (await t!.app.request(`/v1/receipts?ids=${ok},${grey},${ink}`)).json()) as {
            id: string;
            status: string;
          }[]
        ).map((r) => [r.id, r]),
      );
    expect((await receipts())[ok]?.status).toBe("pending_review");
    for (const id of [ok, grey, ink]) await moderateFragment(t.db, t.deps.moderation, id);
    const r = await receipts();
    expect(r[ok]?.status).toBe("accepted");
    expect(r[grey]?.status).toBe("rejected");
    expect(r[ink]?.status).toBe("accepted");
    const f = await t.db.query.fragments.findFirst({ where: eq(fragments.id, ink) });
    expect(f?.cells?.[0]).toMatchObject({ ocrChar: null }); // nameless ink by default (BR-5)
    await t.db.insert(editions).values({
      date: "2026-11-27",
      no: 331,
      state: "published",
      revision: 1,
      seed: "s",
      sunriseAt: new Date(),
      sunsetAt: new Date(),
      hardDeadlineAt: new Date(),
    });
    await t.db.insert(placements).values({
      editionDate: "2026-11-27",
      revision: 1,
      fragmentId: ok,
      layerId: "field",
      bbox: [80, 520, 22, 66],
    });
    expect((await receipts())[ok]).toEqual({
      id: ok,
      edition: "2026-11-27",
      status: "on_page",
      placement: { layer: "field", bbox: [80, 520, 22, 66] },
    });
  });

  it("uses OCR labels above the confidence floor as fragment text (BR-4)", async () => {
    t = await testApp({ moderation: { ocr: async () => ({ char: "月", confidence: 0.95 }) } });
    const id = (await (await t.post({ type: "handwriting", cells: [cell(), cell()] })).json()).receiptId;
    expect(await moderateFragment(t.db, t.deps.moderation, id)).toBe("pass");
    const f = await t.db.query.fragments.findFirst({ where: eq(fragments.id, id) });
    expect(f?.text).toBe("月月");
  });
});
