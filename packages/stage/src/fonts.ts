import { DEFAULT_FONT, FONT_IDS, FONTS, type FontId, type FontRole } from "@sometimes/spec";

/** Local font stacks for the reader's own chrome (cards, leaves), from the registry. */
export const SERIF = FONTS["songti@1"].fallback;
export const KAI = FONTS["kai@1"].fallback;

/** Font files per font id (an edition's subsets, or the full files on the binder's stage). */
export type FontSources = Partial<Record<FontId, string>>;

interface Face {
  id: FontId;
  family: string;
  face: FontFace;
  loaded: Promise<boolean>;
}

/** One face per file URL: subsets of different editions never share a family name. */
const faces = new Map<string, Face>();
const byFamily = new Map<string, FontId>();

function faceOf(id: FontId, url: string): Face {
  let f = faces.get(url);
  if (!f) {
    const family = `sm${faces.size}-${id.replace("@", "-")}`;
    const [lo, hi] = FONTS[id].weights;
    const face = new FontFace(family, `url("${url}")`, { weight: lo === hi ? String(lo) : `${lo} ${hi}` });
    document.fonts.add(face);
    const loaded = face.load().then(
      () => true,
      () => false,
    );
    f = { id, family, face, loaded };
    faces.set(url, f);
    byFamily.set(family, id);
  }
  return f;
}

export interface FontSet {
  /** CSS font-family for a layer's font prop (or the role's default). */
  stack(font: unknown, role: FontRole): string;
  /** Resolves once every file has loaded or failed (fallback fonts are used for failed ones). */
  ready: Promise<void>;
  /** Whether every file was already loaded when the set was made. */
  loaded: boolean;
}

const isId = (v: unknown): v is FontId => (FONT_IDS as readonly unknown[]).includes(v);

/** Register an edition's fonts and resolve layer fonts to CSS stacks. */
export function fontSet(sources: FontSources | undefined): FontSet {
  const used = new Map<FontId, Face>();
  for (const id of FONT_IDS) {
    const url = sources?.[id];
    if (url && typeof FontFace !== "undefined") used.set(id, faceOf(id, url));
  }
  const all = [...used.values()];
  return {
    stack(font, role) {
      const id = isId(font) ? font : DEFAULT_FONT[role];
      const f = used.get(id);
      // Family names are plain identifiers (no quotes), so stacks fit inside any quoted attribute.
      return f ? `${f.family}, ${FONTS[id].fallback}` : FONTS[id].fallback;
    },
    ready: Promise.all(all.map((f) => f.loaded)).then(() => {}),
    loaded: all.every((f) => f.face.status === "loaded"),
  };
}

/** Load font files up front (the binder's stage measures text synchronously); returns those that loaded. */
export async function preloadFonts(sources: FontSources): Promise<FontSources> {
  const out: FontSources = {};
  for (const id of FONT_IDS) {
    const url = sources[id];
    if (url && (await faceOf(id, url).loaded)) out[id] = url;
  }
  return out;
}

/** The registered font an element's text is drawn with (its first family), if any. */
export function fontOfElement(el: Element): FontId | undefined {
  const first = getComputedStyle(el)
    .fontFamily.split(",")[0]!
    .trim()
    .replace(/^["']|["']$/g, "");
  return byFamily.get(first);
}

/** Characters drawn with each registered font under `root`, sorted and unique: what a subset must keep. */
export function fontUsage(root: Element): Partial<Record<FontId, string>> {
  const chars = new Map<FontId, Set<string>>();
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    const id = el && fontOfElement(el);
    if (!id || !n.textContent) continue;
    const set = chars.get(id) ?? new Set<string>();
    for (const c of n.textContent) set.add(c);
    chars.set(id, set);
  }
  return Object.fromEntries([...chars].map(([id, s]) => [id, [...s].sort().join("")]));
}
