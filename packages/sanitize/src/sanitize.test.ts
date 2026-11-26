import { describe, expect, it } from "vitest";
import { processCustom, rasterize, sanitizeSvg } from "./index";

const wrap = (body: string, attrs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"${attrs}>${body}</svg>`;

/** Each entry must be rejected, and the cleaned output must not keep the payload. */
const MALICIOUS: [string, string, RegExp][] = [
  ["script element", wrap("<script>alert(1)</script>"), /script|alert/i],
  ["uppercase script", wrap("<SCRIPT>alert(1)</SCRIPT>"), /script|alert/i],
  ["CDATA script", wrap("<script><![CDATA[alert(1)]]></script>"), /script|alert/i],
  ["root onload", wrap("<circle r='4'/>", " onload='alert(1)'"), /onload/i],
  ["element onclick", wrap("<rect width='9' height='9' onclick='alert(1)'/>"), /onclick/i],
  ["javascript link", wrap("<a href='javascript:alert(1)'><circle r='5'/></a>"), /javascript|<a/i],
  ["xlink javascript", wrap("<a xlink:href='javascript:alert(1)'><circle r='5'/></a>"), /javascript|<a/i],
  ["external use", wrap("<use href='https://evil.example/x.svg#a'/>"), /evil|<use/i],
  ["local use", wrap("<defs><path id='p' d='M0 0h9'/></defs><use href='#p'/>"), /<use/i],
  ["external image", wrap("<image href='https://evil.example/a.png' width='9' height='9'/>"), /evil|<image/i],
  ["data image", wrap("<image href='data:image/png;base64,AAAA'/>"), /data:|<image/i],
  [
    "foreignObject iframe",
    wrap("<foreignObject><iframe src='https://evil.example'></iframe></foreignObject>"),
    /evil|iframe|foreignObject/i,
  ],
  ["foreignObject html text", wrap("<foreignObject><div>买买买</div></foreignObject>"), /买|foreignObject/i],
  ["text element", wrap("<text x='10' y='50'>不当文字</text>"), /不当|<text/i],
  ["tspan", wrap("<g><tspan>字</tspan></g>"), /字|tspan/i],
  ["textPath", wrap("<path id='c' d='M0 50h100'/><textPath href='#c'>字</textPath>"), /字|textPath/i],
  [
    "style import",
    wrap("<style>@import url(https://evil.example/x.css)</style><rect width='9' height='9'/>"),
    /evil|@import|<style/i,
  ],
  [
    "style attribute url",
    wrap("<rect width='9' height='9' style='fill:url(https://evil.example/x)'/>"),
    /evil|style=/i,
  ],
  [
    "external paint url",
    wrap("<rect width='9' height='9' fill='url(https://evil.example/g.svg#x)'/>"),
    /evil/i,
  ],
  [
    "external filter url",
    wrap("<rect width='9' height='9' filter='url(https://evil.example/f.svg#f)'/>"),
    /evil/i,
  ],
  ["feImage", wrap("<filter id='f'><feImage href='https://evil.example/a.png'/></filter>"), /evil|feImage/i],
  [
    "animate href",
    wrap("<a><animate attributeName='href' to='javascript:alert(1)'/><circle r='5'/></a>"),
    /javascript|animate/i,
  ],
  [
    "set handler",
    wrap("<rect width='9' height='9'><set attributeName='onmouseover' to='alert(1)'/></rect>"),
    /alert|<set/i,
  ],
  ["title text", wrap("<title>文字</title><circle r='4'/>"), /文字|<title/i],
  [
    "entity declaration",
    `<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>${wrap("<circle r='4'/>")}`,
    /passwd/i,
  ],
  [
    "html root",
    "<html><body><svg viewBox='0 0 9 9'><circle r='4'/></svg><img src=x onerror=alert(1)></body></html>",
    /onerror|<img/i,
  ],
  ["two roots", `${wrap("<circle r='4'/>")}${wrap("<circle r='4'/>")}`, /^$/],
  ["oversize", wrap(`<path d='${"M0 0L1 1".repeat(2400)}'/>`), /^$/],
  ["no size", "<svg xmlns='http://www.w3.org/2000/svg'><circle r='4'/></svg>", /^$/],
];

const LEGAL = {
  arcs: wrap(
    "<g fill='none' stroke='#2a6457' stroke-width='3'><path d='M10 90A40 40 0 0 1 90 90'/><path d='M25 90A25 25 0 0 1 75 90'/></g>",
  ),
  gradient: wrap(
    "<defs><radialGradient id='g'><stop offset='0' stop-color='#e0a33a'/><stop offset='1' stop-color='#e0a33a' stop-opacity='0'/></radialGradient></defs><circle cx='50' cy='50' r='45' fill='url(#g)'/>",
  ),
  filterClip: wrap(
    "<defs><filter id='b'><feGaussianBlur stdDeviation='2'/></filter><clipPath id='c'><rect width='60' height='60'/></clipPath></defs><g clip-path='url(#c)' filter='url(#b)' transform='rotate(10 50 50)'><ellipse cx='40' cy='40' rx='30' ry='20' fill='#b8381f' opacity='0.6'/><polygon points='10,10 50,5 30,40' fill='#1b1b1b'/></g>",
  ),
  noXmlns: "<svg viewBox='0 0 100 100'><rect x='10' y='10' width='80' height='80' fill='#625c53'/></svg>",
};

describe("sanitizeSvg", () => {
  it.each(MALICIOUS)("blocks %s", (_name, src, payload) => {
    const r = sanitizeSvg(src);
    expect(r.ok).toBe(false);
    expect(r.issues.length).toBeGreaterThan(0);
    if (payload.source !== "^$") expect(r.svg).not.toMatch(payload);
  });

  it.each(Object.entries(LEGAL))("keeps %s intact", (_name, src) => {
    const r = sanitizeSvg(src);
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    for (const tag of ["path", "circle", "radialGradient", "feGaussianBlur", "clipPath", "polygon", "rect"])
      if (src.includes(`<${tag}`)) expect(r.svg).toContain(`<${tag}`);
  });

  it("keeps same-document references and presentation attributes", () => {
    const { svg } = sanitizeSvg(LEGAL.filterClip);
    for (const a of [
      'clip-path="url(#c)"',
      'filter="url(#b)"',
      'transform="rotate(10 50 50)"',
      'opacity="0.6"',
    ])
      expect(svg).toContain(a);
  });
});

describe("rasterize", () => {
  it("renders sanitized SVG to PNG deterministically", () => {
    const { svg } = sanitizeSvg(LEGAL.filterClip);
    const a = rasterize(svg, 240);
    expect([a.width, a.height]).toEqual([240, 240]);
    expect([...a.png.slice(1, 4)].map((c) => String.fromCharCode(c)).join("")).toBe("PNG");
    expect(rasterize(svg, 240).png).toEqual(a.png);
    expect(a.png.length).toBeGreaterThan(rasterize(sanitizeSvg(wrap("")).svg, 240).png.length);
  });

  it("runs the full custom pipeline with moderation", async () => {
    const ok = await processCustom(LEGAL.arcs, 300);
    expect(ok.ok && ok.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    const bad = await processCustom(MALICIOUS[0]![1], 300);
    expect(bad.ok).toBe(false);
    const rejected = await processCustom(LEGAL.arcs, 300, async () => ({
      pass: false,
      reason: "OCR found text",
    }));
    expect(rejected).toEqual({ ok: false, issues: ["moderation: OCR found text"] });
  });
});
