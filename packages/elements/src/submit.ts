import { CELL } from "@sometimes/spec";
import { encode, glyphPath, type Stroke } from "@sometimes/strokes";
import { css, html, LitElement, nothing, type PropertyValues, svg } from "lit";
import { Api, dropReceipt, type Receipt, savedReceipts, saveReceipt } from "./client";
import { type Leaf, type Live, leafStyles, leafView } from "./leaf";

type Tab = "word" | "sentence" | "handwriting";
const LABEL: Record<Receipt["status"], string> = {
  pending_review: "审核中",
  accepted: "已收录",
  on_page: "在页上",
  rejected: "未通过",
};
const ERR: Record<string, string> = {
  INVALID_INPUT: "写不了这个",
  SITE_FORBIDDEN: "暂时不能投稿",
  QUOTA_EXCEEDED: "今天投满了",
  REJECTED: "没能投出",
  RATE_LIMITED: "慢一点",
};
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * <sometimes-submit>: the live leaf on top, words, sentences and grid handwriting below (01 §3).
 * `page="off"` drops the leaf (the site calendar already shows it). `for="next"` sends to
 * tomorrow's edition (BR-3a). Emits `sometimes-locate` from "find it".
 */
export class SometimesSubmit extends LitElement {
  static override properties = {
    api: {},
    siteKey: { attribute: "site-key" },
    for: {},
    page: {},
    question: {},
    closed: { type: Boolean },
    tab: { state: true },
    text: { state: true },
    cells: { state: true },
    receipts: { state: true },
    note: { state: true },
    busy: { state: true },
    leaf: { state: true },
    more: { state: true },
  };
  declare api: string;
  declare siteKey: string;
  declare for: "next" | undefined;
  declare page: "on" | "off";
  /** Shown above the form when the leaf is off. */
  declare question: string | undefined;
  /** Only list receipts (the shown page no longer accepts submissions). */
  declare closed: boolean;
  declare tab: Tab;
  declare text: string;
  declare cells: { strokes: Stroke[]; t0: number }[];
  declare receipts: (Receipt & { label: string })[];
  declare note: string;
  declare busy: boolean;
  declare leaf: Leaf | undefined;
  declare more: boolean;
  /** Today's date and the edition submissions go to, from /today. */
  private today: string | undefined;
  private target: string | undefined;
  private drawing: { cell: number; stroke: Stroke } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    super();
    this.api = "/";
    this.siteKey = "";
    this.page = "on";
    this.tab = "word";
    this.text = "";
    this.cells = [{ strokes: [], t0: 0 }];
    this.receipts = [];
    this.note = "";
    this.busy = false;
    this.closed = false;
    this.more = false;
  }

  static override styles = [
    leafStyles,
    css`
    :host { display: block; font: 14px/1.6 system-ui, sans-serif; color: #1b1b1b }
    .page { aspect-ratio: 3 / 5; background: #fbf8f1; box-shadow: 0 1px 4px rgba(0,0,0,.12); margin-bottom: 14px }
    .q { font-family: serif; margin-bottom: 8px }
    button { font: inherit; border: 0; background: none; color: #6b655c; padding: 2px 4px; cursor: pointer }
    button:hover { color: #1b1b1b }
    .tabs { display: flex; gap: 14px; margin-bottom: 6px; font-family: serif }
    .tabs button { padding: 2px 0; border-bottom: 1px solid transparent }
    .tabs button[aria-selected="true"] { color: #1b1b1b; border-bottom-color: #1b1b1b }
    input, textarea { width: 100%; box-sizing: border-box; font: inherit; padding: 6px 0; border: 0; border-bottom: 1px solid #0003; background: none; outline: none; resize: none }
    input:focus, textarea:focus { border-bottom-color: #1b1b1b }
    .grid { display: flex; gap: 6px; flex-wrap: wrap; align-items: center }
    .cell { width: 84px; height: 84px; touch-action: none; background:
      linear-gradient(#0000 49.4%,#c8402a26 50%,#0000 50.6%),linear-gradient(90deg,#0000 49.4%,#c8402a26 50%,#0000 50.6%); outline: 1px solid #c8402a40; outline-offset: -1px }
    .add { font-size: 18px }
    .tools { display: flex; gap: 8px; margin-top: 2px; font-size: 12px }
    .row { display: flex; justify-content: space-between; align-items: center; margin-top: 8px }
    .send { color: #b8381f; letter-spacing: .3em; font-family: serif; font-size: 15px }
    .send:disabled { opacity: .4 }
    .fine, .note { font-size: 12px; color: #8b8377 } .note { color: #b8381f }
    ul { list-style: none; padding: 0; margin: 10px 0 0; font-size: 12px; color: #6b655c }
    li { display: flex; gap: 10px; align-items: center } li span { color: #1b1b1b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0 }
    li i { font-style: normal } li b { font-weight: 400 } li button { font-size: 12px; padding: 0 }
  `,
  ];

  override connectedCallback() {
    super.connectedCallback();
    void this.refresh();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.timer);
  }

  protected override willUpdate(changed: PropertyValues<this>) {
    if (changed.has("page") || changed.has("for") || changed.has("api")) void this.loadLeaf();
  }

  private get client() {
    return new Api(this.api, this.siteKey);
  }

  /** The leaf of the edition submissions go to; refreshed like the live page (FR-LV-2). */
  private async loadLeaf() {
    clearTimeout(this.timer);
    if (!this.isConnected) return;
    const t = await this.client
      .get<{ date: string; acceptingFor: string }>("/spaces/public/today")
      .catch(() => null);
    if (!t) return;
    this.today = t.date;
    this.target = this.for === "next" ? shift(t.date, 1) : t.acceptingFor;
    if (this.page === "off") return;
    const live = await this.client.get<Live>(`/spaces/public/live?date=${this.target}`).catch(() => null);
    if (live) this.leaf = { kind: this.target > t.date ? "next" : "live", live };
    this.timer = setTimeout(() => void this.loadLeaf(), 30_000 + Math.random() * 30_000);
  }

  /** Reload receipt states (FR-SB-3). */
  async refresh() {
    const saved = savedReceipts();
    if (!saved.length) return;
    const states = await this.client
      .get<Receipt[]>(`/receipts?ids=${saved.map((r) => r.id).join(",")}`)
      .catch(() => []);
    const by = new Map(states.map((s) => [s.id, s]));
    this.receipts = saved.flatMap((r) => {
      const s = by.get(r.id);
      return s ? [{ ...s, label: r.label }] : [];
    });
  }

  private point(e: PointerEvent, el: Element) {
    const r = el.getBoundingClientRect();
    const t = Math.round(performance.now() - this.cells[this.drawing?.cell ?? 0]!.t0);
    return {
      x: Math.round(((e.clientX - r.left) / r.width) * CELL),
      y: Math.round(((e.clientY - r.top) / r.height) * CELL),
      t,
      p: e.pressure > 0 && e.pointerType === "pen" ? Math.round(e.pressure * 255) : 128,
    };
  }

  private down(i: number, e: PointerEvent) {
    const el = e.currentTarget as Element;
    el.setPointerCapture(e.pointerId);
    const c = this.cells[i]!;
    if (!c.strokes.length) c.t0 = performance.now();
    this.drawing = { cell: i, stroke: [] };
    this.drawing.stroke.push(this.point(e, el));
    c.strokes = [...c.strokes, this.drawing.stroke];
    this.requestUpdate();
  }

  private move(e: PointerEvent) {
    if (!this.drawing) return;
    this.drawing.stroke.push(this.point(e, e.currentTarget as Element));
    this.requestUpdate();
  }

  private up = () => {
    this.drawing = null;
  };

  private edit(fn: (c: { strokes: Stroke[]; t0: number }[]) => void) {
    const next = this.cells.map((c) => ({ ...c, strokes: [...c.strokes] }));
    fn(next);
    this.cells = next;
  }

  private body() {
    const target = this.for === "next" ? { for: "next" } : {};
    if (this.tab !== "handwriting") return { type: this.tab, text: this.text, ...target };
    const cells = this.cells.filter((c) => c.strokes.length);
    return {
      type: "handwriting",
      cells: cells.map((c) => ({
        v: 1,
        w: CELL,
        h: CELL,
        durationMs: Math.max(...c.strokes.flat().map((p) => p.t)),
        strokes: encode(c.strokes),
      })),
      ...target,
    };
  }

  private async send() {
    this.busy = true;
    this.note = "";
    try {
      const { status, json } = await this.client.send("POST", "/fragments", this.body());
      if (status !== 202) {
        this.note = ERR[(json as { error?: { code: string } })?.error?.code ?? ""] ?? "没能投出";
        return;
      }
      const r = json as { receiptId: string; edition: string };
      const label =
        this.tab === "handwriting" ? `${this.cells.filter((c) => c.strokes.length).length} 个字` : this.text;
      saveReceipt({ id: r.receiptId, edition: r.edition, label });
      this.text = "";
      this.cells = [{ strokes: [], t0: 0 }];
      this.dispatchEvent(
        new CustomEvent("sometimes-submitted", { detail: r, bubbles: true, composed: true }),
      );
      await this.refresh();
      // Let the new fragment show up on the leaf once moderation passes.
      clearTimeout(this.timer);
      if (this.page !== "off") this.timer = setTimeout(() => void this.loadLeaf(), 4_000);
    } finally {
      this.busy = false;
    }
  }

  private async drop(id: string) {
    const { status } = await this.client.send("DELETE", `/fragments/${id}`);
    if (status === 204 || status === 404) dropReceipt(id);
    else this.note = "已封存，删不了";
    await this.refresh();
  }

  private locate(r: Receipt) {
    this.dispatchEvent(
      new CustomEvent("sometimes-locate", {
        detail: { edition: r.edition, src: r.id, placement: r.placement },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private input() {
    if (this.tab === "word")
      return html`<input maxlength="8" placeholder="一个词" .value=${this.text} @input=${(e: Event) => (this.text = (e.target as HTMLInputElement).value)} />`;
    if (this.tab === "sentence")
      return html`<textarea rows="2" maxlength="60" placeholder="一句话" .value=${this.text} @input=${(e: Event) => (this.text = (e.target as HTMLTextAreaElement).value)}></textarea>`;
    return html`<div class="grid">
        ${this.cells.map(
          (
            c,
            i,
          ) => html`<svg class="cell" viewBox="0 0 256 256" @pointerdown=${(e: PointerEvent) => this.down(i, e)} @pointermove=${this.move} @pointerup=${this.up} @pointercancel=${this.up}>
            ${svg`<path d=${glyphPath(c.strokes)} fill="#1b1b1b" />`}
          </svg>`,
        )}
        ${this.cells.length < 4 ? html`<button class="add" aria-label="加一格" @click=${() => this.edit((cs) => cs.push({ strokes: [], t0: 0 }))}>＋</button>` : nothing}
      </div>
      <div class="tools">
        <button @click=${() => this.edit((cs) => cs.findLast((c) => c.strokes.length)?.strokes.pop())}>撤销</button>
        <button @click=${() => this.edit((cs) => (cs[cs.length - 1]!.strokes = []))}>清空</button>
      </div>`;
  }

  private list() {
    if (!this.receipts.length) return nothing;
    const shown = this.more ? this.receipts : this.receipts.slice(0, 3);
    const here = this.target;
    return html`<ul>
      ${shown.map(
        (
          r,
        ) => html`<li>${r.edition !== here ? html`<i>${r.edition.slice(5).replace("-", "/")}</i>` : nothing}<span>${r.label}</span><b>${LABEL[r.status]}</b>
          ${r.status === "on_page" ? html`<button @click=${() => this.locate(r)}>找到</button>` : nothing}
          ${r.status === "pending_review" || r.status === "accepted" ? html`<button @click=${() => this.drop(r.id)}>删</button>` : nothing}</li>`,
      )}
      ${this.receipts.length > 3 && !this.more ? html`<li><button @click=${() => (this.more = true)}>更多</button></li>` : nothing}
    </ul>`;
  }

  override render() {
    const tabs: [Tab, string][] = [
      ["word", "词"],
      ["sentence", "句"],
      ["handwriting", "字"],
    ];
    const page =
      this.page !== "off" && this.leaf
        ? html`<div class="page">${leafView(this.leaf, this.today)}</div>`
        : nothing;
    const form = this.closed
      ? html`<div class="fine">已封存，明天见</div>`
      : html`${this.page === "off" && this.question ? html`<div class="q">${this.question}</div>` : nothing}
      <div class="tabs" role="tablist">${tabs.map(([k, l]) => html`<button role="tab" aria-selected=${this.tab === k} @click=${() => (this.tab = k)}>${l}</button>`)}</div>
      ${this.input()}
      <div class="row"><span class="fine">投递即同意《投稿说明》</span><button class="send" ?disabled=${this.busy} @click=${this.send}>投递</button></div>`;
    return html`${page}${form}
      ${this.note ? html`<div class="note">${this.note}</div>` : nothing}
      ${this.list()}`;
  }
}

if (!customElements.get("sometimes-submit")) customElements.define("sometimes-submit", SometimesSubmit);

declare global {
  interface HTMLElementTagNameMap {
    "sometimes-submit": SometimesSubmit;
  }
}
