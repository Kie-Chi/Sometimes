import { css, html, LitElement, nothing } from "lit";
import { unsafeSVG } from "lit/directives/unsafe-svg.js";
import { Api } from "./client";
import type { SometimesPage } from "./index";
import "./index";

type Today = { date: string; first: string | null; state: string };
type Flip = { s: HTMLElement; anims: Animation[] };
type Drag = {
  x: number;
  y: number;
  id: number;
  touch: boolean;
  p: number;
  dir?: number;
  to?: string;
  f?: Flip;
};

const W = 300;
const CN = "〇一二三四五六七八九";
const MON = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];
const cnDay = (d: number) =>
  d < 10
    ? CN[d]
    : d === 10
      ? "十"
      : d < 20
        ? `十${CN[d - 10]}`
        : `${CN[Math.floor(d / 10)]}十${d % 10 ? CN[d % 10] : ""}`;
const label = (iso: string) => {
  const [, m = 1, d = 1] = iso.split("-").map(Number);
  return `${MON[m - 1]}月${cnDay(d)}日`;
};
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

// Binding holes: two groups around a centre gap that the hanger passes through.
const HOLES: number[] = [];
for (const [a, b] of [
  [16, W / 2 - 24],
  [W / 2 + 24, W - 16],
] as const)
  for (let i = 0; i < 6; i++) HOLES.push(a + ((b - a) * (i + 0.5)) / 6);
const HOLES_HTML = `<div class=holes>${HOLES.map((x) => `<i style=left:${((x - 2.5) / W) * 100}%></i>`).join("")}</div>`;
const WIRE =
  "<defs><linearGradient id=wg x1=0 y1=0 x2=1 y2=0><stop offset=0 stop-color=#2c2824 /><stop offset=.5 stop-color=#9a948a /><stop offset=1 stop-color=#2c2824 /></linearGradient></defs>" +
  HOLES.flatMap((x) =>
    [-1.7, 1.7].map(
      (dx) =>
        "<rect x=" +
        (x + dx - 1.3) +
        " y=1.5 width=2.6 height=17 rx=1.3 fill=none stroke=url(#wg) stroke-width=.9 />",
    ),
  ).join("");

// A sheet hinges on the wire and lifts toward the reader; at 90° it is edge-on and disappears.
const LIFT: Keyframe[] = [{ transform: "rotateX(0deg)" }, { transform: "rotateX(90deg)" }];
const DARK: Keyframe[] = [{ opacity: 0 }, { opacity: 0.32 }];

/**
 * <sometimes-calendar>: the server site's wall calendar (FR-AR-2). One sheet per day from the first
 * published edition to tomorrow. Flips lift sheets drawn from each edition's flip.jpg; the live
 * <sometimes-page> underneath takes over once it has loaded. Not part of the embeddable bundle.
 */
export class SometimesCalendar extends LitElement {
  static override properties = {
    api: {},
    siteKey: { attribute: "site-key" },
    today: { state: true },
    days: { state: true },
    cur: { state: true },
    picking: { state: true },
    month: { state: true },
  };
  declare api: string;
  declare siteKey: string;
  declare today: Today | undefined;
  declare days: string[];
  declare cur: string;
  declare picking: boolean;
  declare month: [number, number];
  /** date -> flip image url (null for closed editions); absent when not published. */
  private items = new Map<string, string | null>();
  private loaded = new Map<string, { at: number; p: Promise<void> }>();
  private busy = false;
  private queued: string | null = null;
  private drag: Drag | null = null;
  private poll: ReturnType<typeof setInterval> | undefined;

  constructor() {
    super();
    this.api = "/";
    this.siteKey = "";
    this.days = [];
    this.cur = "";
    this.picking = false;
    this.month = [0, 0];
  }

  private get client() {
    return new Api(this.api, this.siteKey);
  }
  private get pageEl() {
    return this.renderRoot.querySelector("sometimes-page") as SometimesPage;
  }
  private get stack() {
    return this.renderRoot.querySelector(".stack") as HTMLElement;
  }
  private get under() {
    return this.renderRoot.querySelector(".under") as HTMLElement;
  }
  private get cast() {
    return this.renderRoot.querySelector(".cast") as HTMLElement;
  }
  private get cal() {
    return this.renderRoot.querySelector(".cal") as HTMLElement;
  }

  override connectedCallback() {
    super.connectedCallback();
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("click", this.onDoc);
    window.addEventListener("sometimes-locate", this.onLocate);
    this.poll = setInterval(() => void this.refresh(), 300_000);
    void this.refresh().then(() => this.prefetch());
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("click", this.onDoc);
    window.removeEventListener("sometimes-locate", this.onLocate);
    clearInterval(this.poll);
  }

  private async refresh() {
    const t = await this.client.get<Today>("/spaces/public/today").catch(() => null);
    if (!t) return;
    if (this.today?.state !== t.state) this.loaded.delete(t.date.slice(0, 7));
    const last = shift(t.date, 1);
    const days: string[] = [];
    for (let d = t.first && t.first < t.date ? t.first : t.date; d <= last; d = shift(d, 1)) days.push(d);
    this.today = t;
    this.days = days;
    if (!this.cur) this.cur = t.date;
    void this.loadMonth(this.cur.slice(0, 7));
  }

  private loadMonth(m: string): Promise<void> {
    const hit = this.loaded.get(m);
    if (hit && Date.now() - hit.at < 60_000) return hit.p;
    const base = new URL(this.api, location.href);
    const p = this.client
      .get<{ date: string; flip: string | null }[]>(`/spaces/public/editions?month=${m}`)
      .then((rows) => {
        for (const r of rows) this.items.set(r.date, r.flip ? new URL(r.flip, base).toString() : null);
        this.requestUpdate();
      })
      .catch(() => {});
    this.loaded.set(m, { at: Date.now(), p });
    return p;
  }

  /** Warm the neighbours' month lists and flip images so the next sheet never draws blank. */
  private prefetch() {
    const i = this.days.indexOf(this.cur);
    for (const d of [this.days[i - 1], this.days[i + 1]]) {
      if (!d) continue;
      void this.loadMonth(d.slice(0, 7)).then(() => {
        const u = this.items.get(d);
        if (u) new Image().src = u;
      });
    }
  }

  private async prepare(dates: string[]) {
    await Promise.all([...new Set(dates.map((d) => d.slice(0, 7)))].map((m) => this.loadMonth(m)));
    const urls = dates.flatMap((d) => {
      const u = this.items.get(d);
      return u ? [u] : [];
    });
    const loading = Promise.all(
      urls.map((u) => {
        const im = new Image();
        im.src = u;
        return im.decode().catch(() => {});
      }),
    );
    await Promise.race([loading, new Promise((r) => setTimeout(r, 500))]);
  }

  /** Resolves once the page element has loaded and painted `date` (or after a timeout). */
  private ready(date: string) {
    const p = this.pageEl;
    return new Promise<void>((ok) => {
      const fin = () => {
        p.removeEventListener("sometimes-ready", on);
        clearTimeout(timer);
        requestAnimationFrame(() => requestAnimationFrame(() => ok()));
      };
      const on = (e: Event) => {
        if ((e as CustomEvent<{ date: string }>).detail.date === date) fin();
      };
      const timer = setTimeout(fin, 1500);
      p.addEventListener("sometimes-ready", on);
    });
  }

  private face(date: string) {
    const url = this.items.get(date);
    const day = Number(date.slice(8));
    return { url, inner: (url ? "" : `<div class=blank><b>${day}</b>${label(date)}</div>`) + HOLES_HTML };
  }

  private sheet(date: string, z: number) {
    const { url, inner } = this.face(date);
    const s = document.createElement("div");
    s.className = "sheet";
    s.style.zIndex = String(z);
    const f = document.createElement("div");
    f.className = "face";
    if (url) f.style.backgroundImage = `url(${JSON.stringify(url)})`;
    f.innerHTML = `${inner}<div class=shade></div>`;
    s.append(f);
    this.stack.append(s);
    return s;
  }

  /** The page being turned to, shown under the lifting sheets until the live page has loaded. */
  private showUnder(date: string) {
    const { url, inner } = this.face(date);
    const u = this.under;
    u.style.backgroundImage = url ? `url(${JSON.stringify(url)})` : "";
    u.innerHTML = inner;
    u.hidden = false;
  }

  private flip(
    date: string,
    dir: number,
    z: number,
    o: { duration: number; delay?: number; easing: string },
  ): Flip {
    const s = this.sheet(date, z);
    const opt = { ...o, fill: "both" as const };
    const rev = (x: Keyframe[]) => (dir > 0 ? x : [...x].reverse());
    const anims = [
      s.animate(rev(LIFT), opt),
      (s.querySelector(".shade") as HTMLElement).animate(rev(DARK), opt),
    ];
    return { s, anims };
  }

  private cleanup(sheets: HTMLElement[]) {
    this.under.hidden = true;
    for (const s of sheets) s.remove();
  }

  private finish() {
    this.busy = false;
    this.prefetch();
    const q = this.queued;
    this.queued = null;
    if (q) void this.go(q);
  }

  async go(to: string) {
    const days = this.days;
    if (!days.length) return;
    const target = days.includes(to)
      ? to
      : to < (days[0] as string)
        ? (days[0] as string)
        : (days[days.length - 1] as string);
    if (this.busy) {
      this.queued = target;
      return;
    }
    const i = days.indexOf(this.cur);
    const j = days.indexOf(target);
    if (i < 0 || i === j) return;
    this.busy = true;
    this.picking = false;
    if (reduced()) {
      const r = this.ready(target);
      this.cur = target;
      this.pageEl.animate([{ opacity: 0.4 }, { opacity: 1 }], 180);
      await r;
      return this.finish();
    }
    // At most 8 sheets move; long jumps sample evenly through the skipped days (about 1 s in total).
    const dir = j > i ? 1 : -1;
    const n = Math.abs(j - i);
    const k = Math.min(n, 8);
    const idx = [...Array(k)].map((_, x) => i + dir * Math.round((x * n) / k));
    const dates = (dir > 0 ? idx : [...idx.slice(1), j]).map((x) => days[x] as string);
    await this.prepare([...dates, target]);
    const one = k === 1;
    const duration = one ? 560 : Math.max(300, 480 - k * 22);
    const gap = one ? 0 : Math.min(75, 420 / k);
    const easing = dir > 0 ? "cubic-bezier(.5,0,.75,.4)" : "cubic-bezier(.2,.6,.35,1)";
    const flips = dates.map((d, x) =>
      this.flip(d, dir, dir > 0 ? 100 - x : 10 + x, { duration, delay: x * gap, easing }),
    );
    let r: Promise<void> | undefined;
    if (dir > 0) {
      this.showUnder(target);
      r = this.ready(target);
      this.cur = target;
    }
    this.cast.animate(dir > 0 ? [{ opacity: 0.9 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 0.9 }], {
      duration,
      delay: gap * (k - 1),
      easing: "ease-out",
    });
    await Promise.all(flips.map((f) => (f.anims[0] as Animation).finished.catch(() => {})));
    if (dir < 0) {
      r = this.ready(target);
      this.cur = target;
    }
    await r;
    this.cleanup(flips.map((f) => f.s));
    this.finish();
  }

  private step(n: number) {
    const i = this.days.indexOf(this.queued ?? this.cur);
    const to = this.days[i + n];
    if (i >= 0 && to) void this.go(to);
  }

  // Mouse and pen scrub a sheet by dragging; touch swipes sideways so vertical scrolling stays free.
  private down(e: PointerEvent) {
    if (this.busy || reduced()) return;
    this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === "touch", p: 0 };
  }

  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d || d.touch) return;
    const dy = e.clientY - d.y;
    if (!d.f) {
      if (Math.abs(dy) < 8) return;
      const dir = dy < 0 ? 1 : -1;
      const to = this.days[this.days.indexOf(this.cur) + dir];
      if (!to) {
        this.drag = null;
        return;
      }
      (e.currentTarget as HTMLElement).setPointerCapture(d.id);
      this.busy = true;
      d.dir = dir;
      d.to = to;
      if (dir > 0) this.showUnder(to);
      d.f = this.flip(dir > 0 ? this.cur : to, dir, 100, { duration: 1000, easing: "linear" });
      for (const a of d.f.anims) a.pause();
    }
    const along = d.dir === 1 ? -dy : dy;
    d.p = clamp(along / (this.cal.clientHeight * 0.5), 0.01, 0.99);
    for (const a of d.f.anims) a.currentTime = d.p * 1000;
  }

  private up(e: PointerEvent) {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.touch) {
      const dx = e.clientX - d.x;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(e.clientY - d.y)) this.step(dx < 0 ? 1 : -1);
      return;
    }
    if (d.f && d.to && d.dir) void this.settle(d.f, d.dir, d.to, d.p > 0.3);
  }

  private cancel() {
    const d = this.drag;
    this.drag = null;
    if (d?.f && d.to && d.dir) void this.settle(d.f, d.dir, d.to, false);
  }

  private async settle(f: Flip, dir: number, to: string, complete: boolean) {
    for (const a of f.anims) {
      a.playbackRate = complete ? 2.4 : -2.4;
      a.play();
    }
    let r: Promise<void> | undefined;
    if (complete && dir > 0) {
      r = this.ready(to);
      this.cur = to;
    }
    await (f.anims[0] as Animation).finished.catch(() => {});
    if (complete && dir < 0) {
      r = this.ready(to);
      this.cur = to;
    }
    await r;
    this.cleanup([f.s]);
    this.finish();
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.composedPath()[0] as HTMLElement | undefined;
    if (t?.matches?.("input,textarea,select,[contenteditable]")) return;
    if (e.key === "Escape") this.picking = false;
    else if (e.key === "ArrowLeft") this.step(-1);
    else if (e.key === "ArrowRight") this.step(1);
  };

  private onDoc = (e: Event) => {
    if (!this.picking) return;
    const inside = e
      .composedPath()
      .some((n) => n instanceof Element && (n.classList.contains("pick") || n.classList.contains("date")));
    if (!inside) this.picking = false;
  };

  private onLocate = (e: Event) => {
    const d = (e as CustomEvent<{ edition?: string }>).detail;
    if (d?.edition) void this.go(d.edition);
  };

  private togglePick() {
    if (!this.picking) {
      const [y = 0, m = 0] = this.cur.split("-").map(Number);
      this.month = [y, m];
      void this.loadMonth(this.cur.slice(0, 7));
    }
    this.picking = !this.picking;
  }

  private moveMonth(n: number) {
    let [y, m] = this.month;
    m += n;
    if (m < 1) [y, m] = [y - 1, 12];
    if (m > 12) [y, m] = [y + 1, 1];
    this.month = [y, m];
    void this.loadMonth(`${y}-${String(m).padStart(2, "0")}`);
  }

  private pickDay(ds: string) {
    this.picking = false;
    void this.go(ds);
  }

  private pick() {
    const [y, m] = this.month;
    const set = new Set(this.days);
    const today = (this.today as Today).date;
    const mk = `${y}-${String(m).padStart(2, "0")}`;
    const lo = (this.days[0] as string).slice(0, 7);
    const hi = (this.days[this.days.length - 1] as string).slice(0, 7);
    const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return html`<div class=pick role=dialog aria-label=选择日期>
      <header>
        <button aria-label=上个月 style=${mk > lo ? "" : "visibility:hidden"} @click=${() => this.moveMonth(-1)}>‹</button>
        <b>${y} · ${MON[m - 1]}月</b>
        <button aria-label=下个月 style=${mk < hi ? "" : "visibility:hidden"} @click=${() => this.moveMonth(1)}>›</button>
      </header>
      <div class=grid>
        ${[..."日一二三四五六"].map((c) => html`<span>${c}</span>`)}
        ${Array.from({ length: lead }, () => html`<span></span>`)}
        ${Array.from({ length: count }, (_, k) => {
          const ds = `${mk}-${String(k + 1).padStart(2, "0")}`;
          const on = set.has(ds);
          const dim = on && ds < today && !this.items.has(ds);
          return html`<button class=${on ? (dim ? "on dim" : "on") : ""} ?disabled=${!on} aria-current=${ds === this.cur ? "date" : nothing} @click=${() => this.pickDay(ds)}>${k + 1}</button>`;
        })}
      </div>
      <footer><button @click=${() => this.pickDay(today)}>回到今天</button></footer>
    </div>`;
  }

  override render() {
    const t = this.today;
    if (!t) return nothing;
    const i = this.days.indexOf(this.cur);
    const accepting =
      this.cur > t.date || (this.cur === t.date && t.state !== "published" && t.state !== "binding");
    const tail = this.cur === t.date ? " · 今天" : this.cur > t.date ? " · 明天" : "";
    return html`<div class=room>
        <button class=nav aria-label=前一天 ?disabled=${i <= 0} @click=${() => this.step(-1)}><svg viewBox='0 0 18 18'><path d='M11.5 3.5 6 9l5.5 5.5' /></svg></button>
        <div class=hang>
          <svg class=hanger viewBox='0 0 300 60'>
            <defs><radialGradient id=n cx=.35 cy=.35><stop offset=0 stop-color=#e2ddd3 /><stop offset=1 stop-color=#6d665c /></radialGradient></defs>
            <ellipse cx=151.5 cy=10 rx=4.5 ry=2 fill='rgba(60,45,30,.16)' />
            <path d='M137 52 L148.4 10 Q150 6 151.6 10 L163 52' fill=none stroke=#4a443d stroke-width=.9 stroke-linecap=round stroke-linejoin=round />
            <circle cx=150 cy=7 r=3.2 fill='url(#n)' />
          </svg>
          <div class=cal>
            <div class=stack>
              <div class=page @pointerdown=${this.down} @pointermove=${this.move} @pointerup=${this.up} @pointercancel=${this.cancel}>
                <sometimes-page .api=${this.api} site-key=${this.siteKey} .date=${this.cur} nav=off submit=off managed></sometimes-page>
                <div class=holes>${HOLES.map((x) => html`<i style='left:${((x - 2.5) / W) * 100}%'></i>`)}</div>
              </div>
              <div class=under hidden></div>
              <div class=cast></div>
            </div>
            <svg class=wire viewBox='0 0 300 22'>${unsafeSVG(WIRE)}</svg>
          </div>
        </div>
        <button class=nav aria-label=后一天 ?disabled=${i < 0 || i >= this.days.length - 1} @click=${() => this.step(1)}><svg viewBox='0 0 18 18'><path d='M6.5 3.5 12 9l-5.5 5.5' /></svg></button>
      </div>
      <div class=foot>
        <button class=date aria-haspopup=dialog aria-expanded=${this.picking ? "true" : "false"} @click=${this.togglePick}>${label(this.cur)}${tail}</button>
        ${this.picking ? this.pick() : nothing}
      </div>
      <div class=sr aria-live=polite>${label(this.cur)}</div>
      <div class=sub><sometimes-submit page="off" api=${this.api} site-key=${this.siteKey} ?closed=${!accepting} .for=${this.cur > t.date ? "next" : undefined}></sometimes-submit></div>`;
  }

  static override styles = css`
    :host{display:block;--wall:#e8e3d9;--ink:#3b3631;--muted:#8b8377;--accent:#b8381f;font:13px/1.5 'Songti SC','Noto Serif SC',serif;color:var(--ink)}
    *{box-sizing:border-box}
    .room{display:flex;justify-content:center;align-items:center;gap:8px}
    .nav{flex:none;width:40px;height:64px;border:0;background:none;color:var(--muted);opacity:.55;cursor:pointer;border-radius:8px;transition:opacity .2s,color .2s;padding:0}
    .nav:hover{opacity:1;color:var(--ink)}
    .nav:focus-visible{outline:1px solid var(--muted);opacity:1}
    .nav:disabled{opacity:0;pointer-events:none}
    .nav svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
    .hang{position:relative;flex:0 1 360px;min-width:0;container-type:inline-size}
    .hanger{position:absolute;left:0;top:-2cqw;width:100%;height:auto;pointer-events:none;overflow:visible;z-index:2}
    .cal{position:relative;margin-top:14.667cqw;aspect-ratio:3/5}
    .cal::before,.cal::after{content:'';position:absolute;top:0;bottom:-5px;left:.6cqw;right:.6cqw;border-radius:0 0 2px 2px}
    .cal::before{box-shadow:0 14px 26px -12px rgba(74,58,38,.38),0 2px 5px rgba(74,58,38,.12)}
    .cal::after{background:#eee9df;border-bottom:1px solid #d9d2c5;box-shadow:inset 0 -2.5px 0 #f3efe6}
    .cal::after,.page,.face,.under{-webkit-mask:radial-gradient(circle 15px at 50% -4px,#0000 98%,#000);mask:radial-gradient(circle 15px at 50% -4px,#0000 98%,#000)}
    .stack{position:absolute;inset:0;perspective:2600px;perspective-origin:50% 0;z-index:1}
    .page,.face,.under{position:absolute;inset:0;border-radius:2px;background:#f5f1e8 center/100% 100% no-repeat}
    .page{z-index:1;overflow:hidden;touch-action:pan-y}
    .page sometimes-page{display:block;width:100%;height:100%;overflow:hidden}
    .under{z-index:5;pointer-events:none}
    .under[hidden]{display:none}
    .cast{position:absolute;inset:0;z-index:6;border-radius:2px;background:linear-gradient(rgba(60,42,25,.32),rgba(60,42,25,0) 45%);opacity:0;pointer-events:none}
    .sheet{position:absolute;inset:0;transform-origin:50% 0;will-change:transform;pointer-events:none}
    .sheet .face{inset:-1px;border:1px solid transparent;background-clip:padding-box;backface-visibility:hidden;outline:1px solid transparent}
    .shade{position:absolute;inset:0;background:linear-gradient(#2a1d10,#5a4632);opacity:0}
    .holes{position:absolute;left:0;right:0;top:6px;height:6px;pointer-events:none;z-index:3}
    .holes i{position:absolute;top:0;width:5px;height:5px;border-radius:50%;background:rgba(48,40,32,.55);box-shadow:inset 0 1px 1px rgba(0,0,0,.4)}
    .blank{position:absolute;inset:0;display:flex;flex-direction:column;align-items:flex-start;padding:24% 9cqw 0;font-size:3.8cqw;letter-spacing:.3em;color:var(--muted)}
    .blank b{font:300 46cqw/.9 'Songti SC','Noto Serif SC',serif;letter-spacing:-.04em;margin-left:-1.5cqw;color:#1b1b1b;margin-bottom:3cqw}
    .wire{position:absolute;left:0;top:-3cqw;width:100%;height:auto;z-index:3;pointer-events:none;overflow:visible}
    .foot{position:relative;display:flex;justify-content:center;margin-top:20px}
    .date{border:0;background:none;font:inherit;font-size:13px;letter-spacing:.12em;color:var(--muted);cursor:pointer;padding:4px 8px;border-radius:6px}
    .date:hover,.date[aria-expanded=true]{color:var(--ink)}
    .pick{position:absolute;bottom:calc(100% + 4px);left:50%;transform:translateX(-50%);background:#faf7f1;border-radius:10px;padding:12px 12px 10px;box-shadow:0 10px 30px -8px rgba(60,45,30,.35),0 0 0 .5px rgba(60,45,30,.15);width:232px;z-index:10;font-size:12px;transform-origin:50% 100%;animation:pop .16s cubic-bezier(.2,.8,.2,1)}
    @keyframes pop{from{opacity:0;transform:translateX(-50%) translateY(4px) scale(.97)}}
    .pick header{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;letter-spacing:.1em}
    .pick header button,.pick footer button{border:0;background:none;color:var(--muted);cursor:pointer;font:inherit;padding:0 6px}
    .pick footer{text-align:center;margin-top:6px}
    .pick footer button{color:var(--accent);letter-spacing:.1em}
    .grid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center}
    .grid span{color:#b9b1a4;font-size:11px;padding:2px 0}
    .grid button{border:0;background:none;font:inherit;height:26px;border-radius:50%;color:#c8c0b3;padding:0}
    .grid button.on{color:var(--ink);cursor:pointer}
    .grid button.on:hover{background:#ece6da}
    .grid button.dim{color:#aaa296}
    .grid button[aria-current]{background:var(--accent);color:#fff}
    .sub{width:min(100%,420px);margin:22px auto 0;padding:0 8px}
    .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
    @media (prefers-reduced-motion:reduce){.pick{animation:none}}
  `;
}

if (!customElements.get("sometimes-calendar")) customElements.define("sometimes-calendar", SometimesCalendar);

declare global {
  interface HTMLElementTagNameMap {
    "sometimes-calendar": SometimesCalendar;
  }
}
