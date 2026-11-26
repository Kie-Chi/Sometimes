import { Resvg } from "@resvg/resvg-js";
import { LIMITS } from "@sometimes/spec";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";

/**
 * Restricted SVG for custom decorations and backgrounds (05 S5/S6): shapes, paths, gradients,
 * clip paths, masks and filters only. No text, images, references to other documents, scripts,
 * styles, animation or links.
 */
const FORBID_TAGS = [
  "a",
  "animate",
  "animateMotion",
  "animateTransform",
  "desc",
  "feImage",
  "font",
  "font-face",
  "foreignObject",
  "glyph",
  "iframe",
  "image",
  "metadata",
  "script",
  "set",
  "style",
  "switch",
  "text",
  "textPath",
  "title",
  "tref",
  "tspan",
  "use",
];
const FORBID_ATTR = ["href", "xlink:href", "style", "src", "action", "formaction"];
/** Only same-document references such as fill="url(#g)" are allowed. */
const BAD_VALUE = /url\(\s*(?!['"]?#)|javascript:|data:|@import|expression\(/i;

const purify = createDOMPurify(new JSDOM("").window as unknown as Parameters<typeof createDOMPurify>[0]);
let dropped: string[] = [];
purify.addHook("uponSanitizeElement", (node, data) => {
  const tag = data.tagName;
  if (tag && tag !== "#text" && tag !== "body" && !data.allowedTags[tag]) dropped.push(`<${tag}>`);
  else if (FORBID_TAGS.some((t) => t.toLowerCase() === tag)) dropped.push(`<${tag}>`);
  void node;
});
purify.addHook("uponSanitizeAttribute", (node, data) => {
  const name = data.attrName;
  if (BAD_VALUE.test(data.attrValue)) data.keepAttr = false;
  if (!data.keepAttr || /^on/i.test(name) || FORBID_ATTR.includes(name) || !data.allowedAttributes[name])
    dropped.push(`${node.nodeName.toLowerCase()}@${name}`);
});

export interface SanitizeResult {
  ok: boolean;
  /** The cleaned SVG (present even when not ok, for diagnostics; never shipped when not ok). */
  svg: string;
  /** Why the source was rejected: removed elements/attributes or structural problems. */
  issues: string[];
}

/**
 * Sanitize a model-written SVG. Anything outside the whitelist is removed and makes the result
 * not ok, so the composer is told to fix it instead of silently publishing a changed graphic.
 */
export function sanitizeSvg(source: string): SanitizeResult {
  const issues: string[] = [];
  const bytes = new TextEncoder().encode(source).length;
  if (bytes > LIMITS.customBytes) issues.push(`too large: ${bytes}B > ${LIMITS.customBytes}B`);
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) issues.push("doctype or entity declaration");
  dropped = [];
  const frag = purify.sanitize(source, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS,
    FORBID_ATTR,
    ALLOW_DATA_ATTR: false,
    KEEP_CONTENT: false,
    RETURN_DOM_FRAGMENT: true,
  });
  issues.push(...new Set(dropped));
  const nodes = [...frag.childNodes].filter((n) => n.nodeType !== 3 || n.textContent?.trim());
  const root = nodes.length === 1 && nodes[0]!.nodeName.toLowerCase() === "svg";
  if (!root) issues.push("root element must be a single <svg>");
  const clean = nodes.map((n) => (n as Element).outerHTML ?? n.textContent ?? "").join("");
  const svg =
    root && !/^\s*<svg[^>]*\sxmlns=/i.test(clean)
      ? clean.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"')
      : clean;
  if (root && !/\sviewBox=/i.test(svg) && !(/\swidth=/i.test(svg) && /\sheight=/i.test(svg)))
    issues.push("missing viewBox (or width and height)");
  return { ok: issues.length === 0, svg, issues };
}

/** Rasterize a sanitized SVG to PNG at the given width. resvg runs no scripts and loads nothing external. */
export function rasterize(svg: string, width: number): { png: Uint8Array; width: number; height: number } {
  const r = new Resvg(svg, {
    fitTo: { mode: "width", value: Math.max(1, Math.round(width)) },
    font: { loadSystemFonts: false },
  });
  const img = r.render();
  return { png: new Uint8Array(img.asPng()), width: img.width, height: img.height };
}

/** Image moderation (S6: OCR and image review of the raster). M2 allows everything; M3 plugs in the cloud. */
export type ImageModerator = (png: Uint8Array) => Promise<{ pass: boolean; reason?: string }>;
export const allowAllImages: ImageModerator = async () => ({ pass: true });

export type CustomResult = { ok: true; png: Uint8Array; dataUrl: string } | { ok: false; issues: string[] };

/** Full custom pipeline: sanitize → rasterize → moderate. */
export async function processCustom(
  source: string,
  width: number,
  moderate: ImageModerator = allowAllImages,
): Promise<CustomResult> {
  const s = sanitizeSvg(source);
  if (!s.ok) return { ok: false, issues: s.issues };
  let png: Uint8Array;
  try {
    png = rasterize(s.svg, width).png;
  } catch (e) {
    return { ok: false, issues: [`rasterize failed: ${(e as Error).message}`] };
  }
  const m = await moderate(png);
  if (!m.pass) return { ok: false, issues: [`moderation: ${m.reason ?? "rejected"}`] };
  return { ok: true, png, dataUrl: `data:image/png;base64,${Buffer.from(png).toString("base64")}` };
}
