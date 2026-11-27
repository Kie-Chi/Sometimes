import { readableSpec } from "@sometimes/spec";

/** Minimal API client shared by the elements (03 §4); state lives in the host page's localStorage. */
export interface Placement {
  layer: string;
  bbox: number[];
}
export interface Receipt {
  id: string;
  edition: string;
  status: "pending_review" | "accepted" | "on_page" | "rejected";
  placement?: Placement;
}

const KEY = "sometimes:";

function store<T>(name: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(KEY + name) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Random per-site device id (FR-SB-1, NFR-7: no fingerprinting). */
export function deviceId(): string {
  let id = store<string | null>("device", null);
  if (!id) {
    id = `dev_${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;
    localStorage.setItem(`${KEY}device`, JSON.stringify(id));
  }
  return id;
}

export const savedReceipts = () => store<{ id: string; edition: string; label: string }[]>("receipts", []);
export function saveReceipt(r: { id: string; edition: string; label: string }) {
  localStorage.setItem(`${KEY}receipts`, JSON.stringify([r, ...savedReceipts()].slice(0, 30)));
}
export function dropReceipt(id: string) {
  localStorage.setItem(`${KEY}receipts`, JSON.stringify(savedReceipts().filter((r) => r.id !== id)));
}

/**
 * The stored story image beside a spec this reader cannot draw (a higher major version), or null
 * when it can draw it. `specUrl` is where the spec was finally fetched from.
 */
export function storyFallback(specUrl: string, version: string | undefined): string | null {
  return readableSpec(version) ? null : specUrl.replace(/spec\.json(?=$|\?)/, "story.png");
}

/** An edition's font subsets resolved against the URL its spec came from. */
export function resolveFonts<T extends { fonts?: Partial<Record<string, string>> }>(
  spec: T,
  specUrl: string,
): T {
  if (!spec.fonts) return spec;
  const fonts = Object.fromEntries(
    Object.entries(spec.fonts).map(([id, rel]) => [id, new URL(rel!, specUrl).href]),
  );
  return { ...spec, fonts };
}

export class Api {
  constructor(
    readonly base: string,
    readonly siteKey = "",
  ) {}
  url(path: string) {
    const base = new URL(this.base.endsWith("/") ? this.base : `${this.base}/`, location.href);
    return new URL(`v1${path}`, base).toString();
  }
  async get<T>(path: string): Promise<T> {
    const r = await fetch(this.url(path));
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    return r.json() as Promise<T>;
  }
  async send(method: "POST" | "DELETE", path: string, body?: unknown) {
    const r = await fetch(this.url(path), {
      method,
      headers: { "Content-Type": "application/json", "X-Site-Key": this.siteKey, "X-Device-Id": deviceId() },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = r.status === 204 ? null : await r.json().catch(() => null);
    return { status: r.status, json };
  }
}
