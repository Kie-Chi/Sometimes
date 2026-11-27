import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lifecycle } from "@sometimes/almanac";
import { fakeEditor, openStage } from "@sometimes/binder";
import { loadPresets } from "@sometimes/presets/node";
import { expect, it } from "vitest";
import { simulate } from "./sim";

const presets = loadPresets();

it("publishes 7 consecutive days at sunset on a virtual clock (06 M3)", async () => {
  const stage = await openStage();
  try {
    const days = await simulate({
      days: 7,
      from: "2026-11-27",
      perDay: 60,
      model: fakeEditor(presets),
      presets,
      modelName: "fake",
      stage,
      workDir: await mkdtemp(join(tmpdir(), "sim-")),
    });
    expect(days.map((d) => d.date)).toEqual([
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    for (const d of days) {
      expect(d.submitted).toBeGreaterThan(40);
      expect(d.accepted).toBeGreaterThan(40);
      expect(d.source).toMatch(/^(agent|preset)$/);
      // Published at the sunset tick, well before the bind target (BIND_TARGET 30 min).
      expect(d.publishedAt).toBe(lifecycle(d.date).sealsAt.toISOString());
      expect(d.maxSimilarity).toBeLessThanOrEqual(0.72);
    }
  } finally {
    await stage.close();
  }
}, 600_000);
