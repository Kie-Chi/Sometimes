import { inkSvg, KAI, render, SERIF, type StageHandle, type StageInput } from "@sometimes/stage";
import { css, html, LitElement, nothing, type PropertyValues, unsafeCSS } from "lit";
import { unsafeSVG } from "lit/directives/unsafe-svg.js";

export type PageSize = "compact" | "standard" | "full";

/**
 * <sometimes-page>: renders an edition. `standard` and `full` scale the composed 900x1500 stage to
 * the element width (`standard` opens a larger view on click); `compact` shows a fixed excerpt card.
 * M1 takes the stage input directly (`input` property or a JSON `src`); the API client comes in M3.
 */
export class SometimesPage extends LitElement {
  static override properties = {
    size: { reflect: true },
    theme: { reflect: true },
    src: {},
    input: { attribute: false },
    zoomed: { state: true },
  };

  declare size: PageSize;
  /** Only affects the frame and the compact card; the composed page always keeps its own colors. */
  declare theme: "auto" | "light" | "dark";
  declare src: string | undefined;
  declare input: StageInput | undefined;
  declare zoomed: boolean;
  private handle: StageHandle | undefined;
  private resize = new ResizeObserver(() => this.paint());
  private lastWidth = 0;

  constructor() {
    super();
    this.size = "standard";
    this.theme = "auto";
    this.zoomed = false;
  }

  static override styles = css`
    :host { display: block; container-type: inline-size; --sm-fg: #1b1b1b; --sm-bg: #fbf8f1; --sm-muted: #6b655c; --sm-accent: #b8381f }
    :host([theme="dark"]) { --sm-fg: #ece6d8; --sm-bg: #1f252d; --sm-muted: #9aa3ad; --sm-accent: #e0a33a }
    @media (prefers-color-scheme: dark) { :host([theme="auto"]) { --sm-fg: #ece6d8; --sm-bg: #1f252d; --sm-muted: #9aa3ad; --sm-accent: #e0a33a } }
    .stage { width: 100%; cursor: zoom-in; box-shadow: 0 1px 4px rgba(0,0,0,.12) }
    :host([size="full"]) .stage { cursor: default }
    dialog { border: 0; padding: 0; background: transparent; max-width: none; max-height: none }
    dialog::backdrop { background: rgba(0,0,0,.6) }
    .card { background: var(--sm-bg); color: var(--sm-fg); border: 1px solid color-mix(in srgb, var(--sm-fg) 18%, transparent); border-radius: 6px; padding: 12px 14px; font-family: ${unsafeCSS(SERIF)} }
    .mast { display: flex; justify-content: space-between; font-size: 12px; letter-spacing: .2em; border-bottom: 1px solid currentColor; padding-bottom: 4px }
    .row { display: flex; gap: 12px; align-items: center; margin-top: 10px }
    .big { font: 900 56px/1 ${unsafeCSS(SERIF)} }
    .sub { font-size: 12px; line-height: 1.6; color: var(--sm-muted) }
    .sub em { font-style: normal; color: var(--sm-accent) }
    .ink { width: 84px; text-align: center; font-size: 11px; color: var(--sm-muted); margin-left: auto }
    .ink svg { width: 84px; height: 84px; display: block; color: var(--sm-fg) }
    .head { font: 16px/1.5 ${unsafeCSS(KAI)}; margin-top: 8px }
  `;

  override connectedCallback() {
    super.connectedCallback();
    this.resize.observe(this);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.resize.disconnect();
  }

  protected override async willUpdate(changed: PropertyValues<this>) {
    if (changed.has("src") && this.src) {
      const res = await fetch(this.src);
      this.input = (await res.json()) as StageInput;
    }
  }

  protected override updated(changed: PropertyValues<this>) {
    if (changed.has("input") || changed.has("size")) {
      this.lastWidth = 0;
      this.paint();
    }
    if (changed.has("zoomed") && this.zoomed) {
      const box = this.renderRoot.querySelector<HTMLElement>(".zoom")!;
      const w = Math.min(window.innerWidth * 0.92, (window.innerHeight * 0.92 * 900) / 1500);
      if (this.input) render(box, this.input, { width: w });
      this.renderRoot.querySelector("dialog")!.showModal();
    }
  }

  private paint() {
    const el = this.renderRoot.querySelector<HTMLElement>(".stage");
    if (!el || !this.input) return;
    const w = Math.floor(this.clientWidth);
    if (!w || w === this.lastWidth) return;
    this.lastWidth = w;
    this.handle = render(el, this.input, { width: w });
  }

  private zoom = () => {
    if (this.size === "standard") this.zoomed = true;
  };

  private unzoom = () => {
    this.zoomed = false;
  };

  /** Zoom to and ring the fragment's place on the page (03 §4 placement). */
  locate(src: string): boolean {
    return this.handle?.locate(src) ?? false;
  }

  clearLocate(): void {
    this.handle?.clear();
  }

  get stageHandle(): StageHandle | undefined {
    return this.handle;
  }

  private compact() {
    const d = this.input!.data;
    const [ch, ink] = Object.entries(d.inks).sort((a, b) => b[1].count - a[1].count)[0] ?? [];
    const a = d.almanac;
    return html`<div class="card">
      <div class="mast"><span>有时</span><span>No.${d.date.no}</span></div>
      <div class="row">
        <div>
          <div class="big">${d.date.day}</div>
          <div class="sub">${d.date.monthCn} · <em>${d.date.weekdayCn}</em><br />${a.jieqi.current}第${a.jieqi.dayIndex}日 · 日落 ${a.sun.set.slice(11, 16)}</div>
        </div>
        ${
          ink
            ? html`<div class="ink"><svg viewBox="0 0 256 256">${unsafeSVG(inkSvg(ink.items.slice(0, 40), ink.count, 128, 128, 256))}</svg>${ink.people} 人写了「${ch}」</div>`
            : nothing
        }
      </div>
      ${d.headline?.length ? html`<div class="head">${d.headline.map((h) => h.text).join("，")}。</div>` : nothing}
    </div>`;
  }

  override render() {
    if (!this.input) return nothing;
    if (this.size === "compact") return this.compact();
    return html`<div class="stage" @click=${this.zoom}></div>
      ${
        this.size === "standard"
          ? html`<dialog @close=${this.unzoom} @click=${(e: Event) => (e.target as HTMLDialogElement).close()}><div class="zoom"></div></dialog>`
          : nothing
      }`;
  }
}

if (!customElements.get("sometimes-page")) customElements.define("sometimes-page", SometimesPage);

declare global {
  interface HTMLElementTagNameMap {
    "sometimes-page": SometimesPage;
  }
}
