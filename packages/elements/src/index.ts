import { inkSvg, KAI, render, SERIF, type StageHandle, type StageInput } from "@sometimes/stage";
import { css, html, LitElement, nothing, type PropertyValues, unsafeCSS } from "lit";
import { unsafeSVG } from "lit/directives/unsafe-svg.js";
import { Api, resolveFonts, storyFallback } from "./client";
import { type Closed, type Leaf, type Live, leafStyles, leafView } from "./leaf";
import "./submit";

export { SometimesSubmit } from "./submit";

type Today = { date: string; state: string; nextTransitionAt: string; acceptingFor: string };
type View = { kind: "stage" } | { kind: "image"; src: string } | Leaf;

const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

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
    api: {},
    siteKey: { attribute: "site-key" },
    nav: {},
    submit: {},
    managed: { type: Boolean },
    date: {},
    view: { state: true },
    today: { state: true },
    source: { state: true },
  };
  declare api: string | undefined;
  declare siteKey: string;
  declare nav: "on" | "off";
  declare submit: "on" | "off";
  /** Hosted by <sometimes-calendar>, which owns date navigation. */
  declare managed: boolean;
  /** Date shown; defaults to today in server mode. */
  declare date: string | undefined;
  declare view: View | undefined;
  declare today: Today | undefined;
  declare source: { x: number; y: number; text: string } | null;
  private pendingLocate: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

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
    this.siteKey = "";
    this.nav = "off";
    this.submit = "off";
    this.managed = false;
    this.source = null;
  }

  private get client() {
    return new Api(this.api!, this.siteKey);
  }

  /** Server mode (03 §4): load today's state, then the shown date's page. */
  async load() {
    await this.loadView();
    if (!this.api) return;
    await this.updateComplete;
    // Lets a host (the calendar) know the shown date's page is in place.
    this.dispatchEvent(
      new CustomEvent("sometimes-ready", { detail: { date: this.date ?? this.today?.date } }),
    );
  }

  private async loadView() {
    if (!this.api) return;
    clearTimeout(this.timer);
    this.today = await this.client.get<Today>("/spaces/public/today");
    const date = this.date ?? this.today.date;
    this.source = null;
    if (date > this.today.date) {
      this.view = { kind: "next", live: await this.client.get<Live>(`/spaces/public/live?date=${date}`) };
    } else if (date === this.today.date && this.today.state !== "published") {
      if (this.today.state === "binding") this.view = { kind: "binding", date };
      else this.view = { kind: "live", live: await this.client.get<Live>("/spaces/public/live") };
      // FR-LC-3: refresh at the next transition (live pages every 30–60 s) with jitter.
      const at = Math.min(
        Date.parse(this.today.nextTransitionAt) - Date.now(),
        this.today.state === "live" ? 30_000 : 3_600_000,
      );
      this.timer = setTimeout(() => void this.load(), Math.max(5_000, at) + Math.random() * 30_000);
    } else {
      const r = await fetch(this.client.url(`/spaces/public/editions/${date}`));
      if (!r.ok) this.view = { kind: "missing", date };
      else {
        const body = (await r.json()) as StageInput | Closed;
        const image = "closed" in body ? null : storyFallback(r.url, body.specVersion);
        if ("closed" in body) this.view = { kind: "closed", closed: body };
        else if (image) {
          this.view = { kind: "image", src: image };
          this.input = undefined;
        } else {
          this.view = { kind: "stage" };
          this.input = resolveFonts(body, r.url);
        }
      }
    }
  }

  private go(days: number) {
    this.date = shift(this.date ?? this.today!.date, days);
  }

  private onLocate = (e: Event) => {
    const d = (e as CustomEvent<{ edition: string; src: string }>).detail;
    if (!this.api) return;
    this.pendingLocate = d.src;
    if (this.managed) {
      if ((this.date ?? this.today?.date) === d.edition) this.tryLocate();
      return;
    }
    if ((this.date ?? this.today?.date) !== d.edition) this.date = d.edition;
    else this.tryLocate();
  };

  private tryLocate() {
    if (this.pendingLocate && this.handle && this.locate(this.pendingLocate)) this.pendingLocate = null;
  }

  /** FR-OP-3: the frame's report link, outside the composition. */
  private async report() {
    const reason = window.prompt("举报这一页的原因")?.trim();
    if (!reason) return;
    const date = this.date ?? this.today?.date;
    const { status } = await this.client.send("POST", "/reports", {
      edition: date,
      reason: reason.slice(0, 200),
    });
    window.alert(status === 202 ? "已收到，我们会尽快处理。" : "没能提交，请稍后再试。");
  }

  /** FR-RC-2: tap a fragment to see when and where it came from. */
  private async showSource(e: MouseEvent) {
    if (
      (e.composedPath() as Element[]).some((n) => n instanceof Element && n.classList.contains("sm-report"))
    )
      return this.report();
    const el = (e.composedPath() as Element[]).find(
      (n) => n instanceof Element && n.hasAttribute?.("data-src"),
    );
    const src = el?.getAttribute("data-src")?.split(" ")[0]?.split("~")[0];
    if (!src || !this.api) return;
    e.stopPropagation();
    const s = await this.client
      .get<{ at: string; site: string | null }>(`/fragments/${encodeURIComponent(src)}/source`)
      .catch(() => null);
    if (!s) return;
    const host = this.getBoundingClientRect();
    this.source = {
      x: e.clientX - host.left,
      y: e.clientY - host.top,
      text: `${s.at.slice(5, 16).replace("T", " ")} 投递${s.site ? ` · 来自 ${s.site}` : ""}`,
    };
  }

  static override styles = [
    leafStyles,
    css`
    :host { display: block; container-type: inline-size; --sm-fg: #1b1b1b; --sm-bg: #fbf8f1; --sm-muted: #6b655c; --sm-accent: #b8381f }
    :host([theme="dark"]) { --sm-fg: #ece6d8; --sm-bg: #1f252d; --sm-muted: #9aa3ad; --sm-accent: #e0a33a }
    @media (prefers-color-scheme: dark) { :host([theme="auto"]) { --sm-fg: #ece6d8; --sm-bg: #1f252d; --sm-muted: #9aa3ad; --sm-accent: #e0a33a } }
    .stage { width: 100%; cursor: zoom-in; box-shadow: 0 1px 4px rgba(0,0,0,.12) }
    :host([size="full"]) .stage { cursor: default }
    dialog { border: 0; padding: 0; background: transparent; max-width: none; max-height: none }
    dialog::backdrop { background: rgba(0,0,0,.6) }
    .card { background: var(--sm-bg); color: var(--sm-fg); border: 1px solid color-mix(in srgb, var(--sm-fg) 18%, transparent); border-radius: 6px; padding: 12px 14px; font-family: ${unsafeCSS(SERIF)} }
    .mast { display: flex; justify-content: space-between; font-size: 12px; letter-spacing: .2em; color: var(--sm-muted) }
    .row { display: flex; gap: 12px; align-items: center; margin-top: 10px }
    .big { font: 900 56px/1 ${unsafeCSS(SERIF)} }
    .sub { font-size: 12px; line-height: 1.6; color: var(--sm-muted) }
    .sub em { font-style: normal; color: var(--sm-accent) }
    .ink { width: 84px; text-align: center; font-size: 11px; color: var(--sm-muted); margin-left: auto }
    .ink svg { width: 84px; height: 84px; display: block; color: var(--sm-fg) }
    .head { font: 16px/1.5 ${unsafeCSS(KAI)}; margin-top: 8px }
    :host { position: relative }
    nav { display: flex; justify-content: space-between; align-items: center; font: 13px ${unsafeCSS(SERIF)}; letter-spacing: .12em; color: var(--sm-muted); margin-bottom: 8px }
    nav button { font-size: 20px; border: 0; background: none; cursor: pointer; color: inherit }
    nav button:disabled { visibility: hidden }
    .leafbox { aspect-ratio: 3 / 5; background: #fbf8f1; box-shadow: 0 1px 4px rgba(0,0,0,.12) }
    sometimes-submit { margin-top: 12px }
    :host([managed]) { height: 100% }
    :host([managed]) .stage { box-shadow: none; cursor: default }
    :host([managed]) .leafbox { aspect-ratio: auto; background: none; box-shadow: none }
    .pop { position: absolute; transform: translate(-50%, -120%); background: #1b1b1b; color: #fff; font-size: 12px; padding: 3px 8px; border-radius: 4px; white-space: nowrap; z-index: 2 }
  `,
  ];

  override connectedCallback() {
    super.connectedCallback();
    this.resize.observe(this);
    if (this.api) window.addEventListener("sometimes-locate", this.onLocate);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.resize.disconnect();
    clearTimeout(this.timer);
    window.removeEventListener("sometimes-locate", this.onLocate);
  }

  protected override async willUpdate(changed: PropertyValues<this>) {
    if ((changed.has("api") || changed.has("date")) && this.api) void this.load();
    if (changed.has("src") && this.src) {
      const res = await fetch(this.src);
      this.input = resolveFonts((await res.json()) as StageInput, res.url);
    }
  }

  protected override updated(changed: PropertyValues<this>) {
    if (changed.has("input") || changed.has("size") || changed.has("view")) {
      this.lastWidth = 0;
      this.paint();
      this.tryLocate();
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
          <div class="sub">${d.date.monthCn} · <em>${d.date.weekdayCn}</em><br />${a.jieqi.current}</div>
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

  private body() {
    const v = this.view;
    if (!v) return leafView({ kind: "loading", date: this.date ?? this.today?.date ?? "" }, this.today?.date);
    if (v.kind === "image") return html`<img class="stage" alt="" src=${v.src} />`;
    if (v.kind !== "stage") return leafView(v, this.today?.date);
    return html`<div class="stage" @click=${(e: MouseEvent) => void this.showSource(e)}></div>
      ${this.source ? html`<div class="pop" style="left:${this.source.x}px;top:${this.source.y}px" @click=${() => (this.source = null)}>${this.source.text}</div>` : nothing}`;
  }

  private server() {
    const today = this.today?.date;
    const shown = this.date ?? today ?? "";
    const accepting = this.view?.kind === "live" || this.view?.kind === "next";
    return html`${
      this.nav === "on" && today
        ? html`<nav><button aria-label="前一天" @click=${() => this.go(-1)}>‹</button><span>${shown.slice(5).replace("-", " / ")}</span><button aria-label="后一天" ?disabled=${shown > today} @click=${() => this.go(1)}>›</button></nav>`
        : nothing
    }
      ${this.body()}
      ${
        this.submit === "on" && this.view && this.view.kind !== "missing"
          ? html`<sometimes-submit page="off" api=${this.api!} site-key=${this.siteKey} ?closed=${!accepting} .for=${this.view?.kind === "next" ? "next" : undefined}></sometimes-submit>`
          : nothing
      }`;
  }

  override render() {
    if (this.api) return this.server();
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
