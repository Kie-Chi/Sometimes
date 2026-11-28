import { createCanvas } from "@napi-rs/canvas";
import { canvasRasterizer } from "@sometimes/field";
import { makeDataset } from "@sometimes/fixtures";
import { PRESETS } from "@sometimes/presets/bundled";
import { describe, expect, it } from "vitest";
import { RENDERERS } from "./components";
import { assemble } from "./index";

const raster = canvasRasterizer(createCanvas, "PingFang SC, Songti SC, sans-serif");
const font = () => "serif";

function headline(credit: string, direction = "h") {
  const ds = makeDataset(300);
  const doc = PRESETS[0]!.build(ds.editor);
  const a = assemble(doc, ds, { raster });
  const l = a.input.layers.find((x) => x.type === "headline")!;
  const html = RENDERERS.headline!(
    { ...l, props: { ...l.props, credit, direction } },
    { theme: a.input.theme, data: a.input.data, uid: "t", font },
  );
  return { html, data: a.input.data };
}

describe("headline credit", () => {
  it.each(["h", "v"])("hours names today's contributors over 24 hourly bars (%s)", (dir) => {
    const { html, data } = headline("hours", dir);
    expect(html).toContain(`集自 ${data.stats.contributors} 位读者`);
    expect(html.match(/<rect /g)).toHaveLength(24);
    // The bars carry no labels: the count stays the page's one number (L20).
    expect(html.match(/<svg[\s\S]*<\/svg>/)![0]).not.toMatch(/<text/);
  });

  it("none prints no credit", () => {
    expect(headline("none").html).not.toContain("位读者");
  });
});
