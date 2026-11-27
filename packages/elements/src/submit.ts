import { CELL } from "@sometimes/spec";
import { encode, glyphPath, type Stroke } from "@sometimes/strokes";
import { css, html, LitElement, nothing, svg } from "lit";
import { Api, dropReceipt, type Receipt, savedReceipts, saveReceipt } from "./client";

type Tab = "word" | "sentence" | "handwriting";
const LABEL: Record<Receipt["status"], string> = {
  pending_review: "审核中",
  accepted: "已收录",
  on_page: "在页上",
  rejected: "未通过",
};
const ERR: Record<string, string> = {
  INVALID_INPUT: "内容不符合要求",
  SITE_FORBIDDEN: "这个站点暂时不能投稿",
  QUOTA_EXCEEDED: "这一期你已经投满了",
  REJECTED: "这条没能投出",
  RATE_LIMITED: "太快了，歇一会儿再投",
};

/**
 * <sometimes-submit>: words, sentences and grid handwriting (01 §3, submit-widget mockup).
 * `for="next"` sends to tomorrow's edition (BR-3a). Emits `sometimes-locate` from "find it".
 */
export class SometimesSubmit extends LitElement {
  static override properties = {
    api: {},
    siteKey: { attribute: "site-key" },
    for: {},
    question: {},
    closed: { type: Boolean },
    tab: { state: true },
    text: { state: true },
    cells: { state: true },
    receipts: { state: true },
    note: { state: true },
    busy: { state: true },
  };
  declare api: string;
  declare siteKey: string;
  declare for: "next" | undefined;
  declare question: string | undefined;
  /** Only list receipts (the shown page no longer accepts submissions). */
  declare closed: boolean;
  declare tab: Tab;
  declare text: string;
  declare cells: { strokes: Stroke[]; t0: number }[];
  declare receipts: (Receipt & { label: string })[];
  declare note: string;
  declare busy: boolean;
  private drawing: { cell: number; stroke: Stroke } | null = null;

  constructor() {
    super();
    this.api = "/";
    this.siteKey = "";
    this.tab = "word";
    this.text = "";
    this.cells = [{ strokes: [], t0: 0 }];
    this.receipts = [];
    this.note = "";
    this.busy = false;
    this.closed = false;
  }

  static override styles = css`
    :host { display: block; font: 14px/1.6 system-ui, sans-serif; color: #1b1b1b; background: #fbf8f1; border: 1px solid #0002; border-radius: 8px; padding: 14px }
    .q { font-family: serif; margin-bottom: 8px } .tabs { display: flex; gap: 6px; margin-bottom: 8px }
    .tabs button[aria-pressed="true"] { background: #1b1b1b; color: #fff }
    button { font: inherit; border: 1px solid #0003; background: #fff; border-radius: 4px; padding: 2px 10px; cursor: pointer }
    input, textarea { width: 100%; box-sizing: border-box; font: inherit; padding: 6px; border: 1px solid #0003; border-radius: 4px }
    .grid { display: flex; gap: 6px; flex-wrap: wrap } .cell { width: 96px; height: 96px; touch-action: none; border: 1px solid #c8402a66; background:
      linear-gradient(#0000 49.4%,#c8402a33 50%,#0000 50.6%),linear-gradient(90deg,#0000 49.4%,#c8402a33 50%,#0000 50.6%) }
    .tools { display: flex; gap: 6px; margin: 6px 0 } .send { width: 100%; margin-top: 8px; padding: 6px; background: #b8381f; color: #fff; letter-spacing: .5em }
    .fine, .note { font-size: 12px; color: #6b655c } .note { color: #b8381f }
    ul { list-style: none; padding: 0; margin: 8px 0 0; font-size: 12px } li { display: flex; gap: 8px; align-items: center }
  `;

  override connectedCallback() {
    super.connectedCallback();
    void this.refresh();
  }

  private get client() {
    return new Api(this.api, this.siteKey);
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
        this.note = ERR[(json as { error?: { code: string } })?.error?.code ?? ""] ?? "投递失败";
        return;
      }
      const r = json as { receiptId: string; edition: string };
      const label =
        this.tab === "handwriting"
          ? `手写 ${this.cells.filter((c) => c.strokes.length).length} 格`
          : this.text;
      saveReceipt({ id: r.receiptId, edition: r.edition, label });
      this.text = "";
      this.cells = [{ strokes: [], t0: 0 }];
      this.dispatchEvent(
        new CustomEvent("sometimes-submitted", { detail: r, bubbles: true, composed: true }),
      );
      await this.refresh();
    } finally {
      this.busy = false;
    }
  }

  private async drop(id: string) {
    const { status } = await this.client.send("DELETE", `/fragments/${id}`);
    if (status === 204 || status === 404) dropReceipt(id);
    else this.note = "已经封存，不能删了";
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
      return html`<input maxlength="8" placeholder="1–8 个字" .value=${this.text} @input=${(e: Event) => (this.text = (e.target as HTMLInputElement).value)} />`;
    if (this.tab === "sentence")
      return html`<textarea rows="2" maxlength="60" placeholder="2–60 字" .value=${this.text} @input=${(e: Event) => (this.text = (e.target as HTMLTextAreaElement).value)}></textarea>`;
    return html`<div class="grid">
        ${this.cells.map(
          (
            c,
            i,
          ) => html`<svg class="cell" viewBox="0 0 256 256" @pointerdown=${(e: PointerEvent) => this.down(i, e)} @pointermove=${this.move} @pointerup=${this.up} @pointercancel=${this.up}>
            ${svg`<path d=${glyphPath(c.strokes)} fill="#1b1b1b" />`}
          </svg>`,
        )}
      </div>
      <div class="tools">
        <button @click=${() => this.edit((cs) => cs.findLast((c) => c.strokes.length)?.strokes.pop())}>撤销一笔</button>
        <button @click=${() => this.edit((cs) => (cs[cs.length - 1]!.strokes = []))}>清空本格</button>
        ${this.cells.length < 4 ? html`<button @click=${() => this.edit((cs) => cs.push({ strokes: [], t0: 0 }))}>加一格</button>` : nothing}
      </div>
      <div class="fine">一格一个字，最多 4 格。很多人写同一个字时，会被叠在一起。</div>`;
  }

  override render() {
    const tabs: [Tab, string][] = [
      ["word", "一个词"],
      ["sentence", "一句话"],
      ["handwriting", "写个字"],
    ];
    const form = this.closed
      ? html`<div class="fine">这一页已经封存。翻到明天，可以投给明天。</div>`
      : html`${this.question ? html`<div class="q">${this.question}</div>` : nothing}
      <div class="tabs">${tabs.map(([k, l]) => html`<button aria-pressed=${this.tab === k} @click=${() => (this.tab = k)}>${l}</button>`)}</div>
      ${this.input()}
      <button class="send" ?disabled=${this.busy} @click=${this.send}>投递</button>
      <div class="fine">投递即同意《投稿说明》：投稿会被匿名展示和归档</div>`;
    return html`${form}
      ${this.note ? html`<div class="note">${this.note}</div>` : nothing}
      ${
        this.receipts.length
          ? html`<ul>
            ${this.receipts.map(
              (
                r,
              ) => html`<li><span>${r.edition.slice(5)}</span><span>${r.label}</span><b>${LABEL[r.status]}</b>
                ${r.status === "on_page" ? html`<button @click=${() => this.locate(r)}>找到它</button>` : nothing}
                ${r.status === "pending_review" || r.status === "accepted" ? html`<button @click=${() => this.drop(r.id)}>删除</button>` : nothing}</li>`,
            )}
          </ul>`
          : nothing
      }`;
  }
}

if (!customElements.get("sometimes-submit")) customElements.define("sometimes-submit", SometimesSubmit);

declare global {
  interface HTMLElementTagNameMap {
    "sometimes-submit": SometimesSubmit;
  }
}
