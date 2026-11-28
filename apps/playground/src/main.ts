import "@sometimes/elements";
import { FAILING_ROUND, makeDataset, SCALES, textOf } from "@sometimes/fixtures";
import { PRESETS } from "@sometimes/presets/bundled";
import { type CompositionInput, DEFAULT_BACKGROUND, THEME_PRESETS } from "@sometimes/spec";
import { assemble, createSession, domEnv, fontSet, render, type TryLayoutResult } from "@sometimes/stage";
import { CATALOG } from "./catalog";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const ALL = [FAILING_ROUND, ...PRESETS];

for (const b of document.querySelectorAll<HTMLButtonElement>("header [data-tab]"))
  b.onclick = () => {
    for (const x of document.querySelectorAll("header [data-tab], .tab")) x.classList.remove("on");
    b.classList.add("on");
    $(`#${b.dataset.tab}`).classList.add("on");
    if (b.dataset.tab === "catalog") drawCatalog();
  };

const presetSel = $<HTMLSelectElement>("#preset");
const scaleSel = $<HTMLSelectElement>("#scale");
presetSel.innerHTML = ALL.map((p) => `<option value="${p.id}">${p.name}</option>`).join("");
presetSel.value = PRESETS[0]!.id;
scaleSel.innerHTML = SCALES.map((n) => `<option value="${n}">${n} 片</option>`).join("");
scaleSel.value = "300";

let ds = makeDataset(300);
let session = createSession(ds, { container: $("#stage") });
const docArea = $<HTMLTextAreaElement>("#doc");
const loadDoc = () => {
  const p = ALL.find((x) => x.id === presetSel.value)!;
  docArea.value = JSON.stringify(p.build(textOf(ds)), null, 2);
};
const budget = () => {
  $("#budget").textContent = `剩余 ${session.roundsLeft} 轮 · 看图 ${session.previewsLeft}/3`;
};
const reset = () => {
  ds = makeDataset(Number(scaleSel.value));
  session = createSession(ds, { container: $("#stage") });
  loadDoc();
  budget();
  run(false);
};

function show(res: TryLayoutResult) {
  const out = $("#result");
  if (!("lint" in res)) {
    out.innerHTML = `<div class="bad">${res.error}</div><ul>${res.issues.map((i) => `<li>${i.layer}: ${i.detail}</li>`).join("")}</ul>`;
    return;
  }
  const checks = res.lint.checks
    .map(
      (c) =>
        `<span class="${c.pass ? "" : "fail"}" title="${c.label}">${c.rule} ${c.pass ? "✓" : "✗"}</span>`,
    )
    .join("");
  out.innerHTML = `<div class="${res.ok ? "ok" : "bad"}">${res.ok ? "通过，可以 submit()" : `${res.issues.length} 个问题`}${res.error ? ` · ${res.error}` : ""}</div>
    <div class="checks">${checks}</div>
    <ul>${res.issues.map((i) => `<li><b>${i.rule}</b> ${i.layer}：${i.detail}</li>`).join("")}</ul>
    <div class="dim">${res.assembled.placements.length} 个落点 · ${res.assembled.coverage.contributors} 位作者${res.preview ? " · 已叠加图层框（预览）" : ""}</div>`;
  $("#metrics").textContent = JSON.stringify(res.metrics, null, 1);
  const ids = [
    "frg_1xZ9",
    "frg_A1",
    ds.inks[0] ? ds.fragments.find((f) => f.char === ds.inks[0]!.char)!.id : "",
    ds.field.glyphs[0]?.src ?? "",
    ds.field.sentences[0]?.src ?? "",
  ];
  $("#samples").innerHTML = `试试：${ids
    .filter(Boolean)
    .map((s) => `<code>${s}</code>`)
    .join("")}`;
  for (const c of document.querySelectorAll<HTMLElement>("#samples code"))
    c.onclick = () => {
      $<HTMLInputElement>("#src").value = c.textContent!;
      $("#locate").click();
    };
  for (const id of ["#std", "#cmp"])
    (document.querySelector(id) as HTMLElement & { input: unknown }).input = res.assembled.input;
}

function run(preview: boolean) {
  let doc: unknown;
  try {
    doc = JSON.parse(docArea.value);
  } catch (e) {
    $("#result").innerHTML = `<div class="bad">JSON 错误：${String(e)}</div>`;
    return;
  }
  const t0 = performance.now();
  const res = session.tryLayout(doc, { preview });
  show(res);
  budget();
  console.info(`try_layout ${Math.round(performance.now() - t0)}ms`);
  lastRes = res;
}
let lastRes: TryLayoutResult | undefined;

$("#run").onclick = () => run($<HTMLInputElement>("#preview").checked);
$("#reset").onclick = reset;
presetSel.onchange = reset;
scaleSel.onchange = reset;
$("#locate").onclick = () => {
  if (lastRes && "handle" in lastRes) lastRes.handle.locate($<HTMLInputElement>("#src").value.trim());
};
$("#unlocate").onclick = () => {
  if (lastRes && "handle" in lastRes) lastRes.handle.clear();
};

let catalogDone = false;
function drawCatalog() {
  if (catalogDone) return;
  catalogDone = true;
  const env = domEnv(fontSet(undefined));
  const cds = makeDataset(300);
  const root = $("#catalog");
  for (const row of CATALOG) {
    const el = document.createElement("div");
    el.className = "cat-row";
    el.innerHTML = `<h3>${row.title}</h3><div class="cat-items"></div>`;
    root.appendChild(el);
    for (const it of row.items) {
      const cell = document.createElement("div");
      cell.className = "cat-item";
      const box = document.createElement("div");
      cell.appendChild(box);
      cell.insertAdjacentHTML("beforeend", `<code>${it.label}</code>`);
      el.querySelector(".cat-items")!.appendChild(cell);
      try {
        const comp: CompositionInput = {
          theme: it.theme ?? { preset: THEME_PRESETS[0] },
          background: it.background ?? DEFAULT_BACKGROUND,
          layers: [
            {
              id: "x",
              box: [16, 16, it.w - 32, it.h - 32],
              ...it.layer,
            } as CompositionInput["layers"][number],
          ],
        };
        const a = assemble(comp, cds, { ...env, canvas: { w: it.w, h: it.h } });
        render(box, a.input, { width: it.w * (it.scale ?? 0.4) });
      } catch (e) {
        box.textContent = String(e);
      }
    }
  }
}

loadDoc();
budget();
run(false);
