import { FAILING_ROUND, makeDataset, textOf } from "@sometimes/fixtures";
import { PRESETS } from "@sometimes/presets/bundled";
import { createSession } from "@sometimes/stage";

/**
 * Headless render target for Playwright: `render.html?preset=<id>&n=<fragments>` draws the page at
 * 900 css px (1:1 with the stage) and reports the try_layout result on `window.__result`.
 */
const q = new URLSearchParams(location.search);
const preset = [...PRESETS, FAILING_ROUND].find((p) => p.id === q.get("preset")) ?? PRESETS[0]!;
const ds = makeDataset(Number(q.get("n") ?? 300));
await document.fonts.ready;
const res = createSession(ds, {
  container: document.querySelector<HTMLElement>("#stage")!,
  width: 900,
}).tryLayout(preset.build(textOf(ds)));
(window as unknown as { __result: unknown }).__result = { ok: res.ok, issues: res.issues };
document.body.dataset.ready = "1";
