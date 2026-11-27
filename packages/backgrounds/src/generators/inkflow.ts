import { decode, normalize } from "@sometimes/strokes";
import { createNoise2D } from "simplex-noise";
import { areaScale, fillPaper, glow, grain, rgba } from "../paint";
import { drawer } from "./drawer";

export default drawer("inkflow@1", (x, p, c, r) => {
  const tint = p.tint ?? c.theme.muted;
  const density = p.density ?? 0.6;
  const noise = createNoise2D(r.fork("noise"));
  fillPaper(x, c);
  for (let i = 0; i < 6; i++)
    glow(x, r() * c.w, r() * c.h, 220 + r() * 320, tint, 0.06 + r() * 0.09 * density, c);
  x.lineWidth = 1.1;
  const lines = Math.round(1400 * density * areaScale(c));
  const flow = ((p.flow ?? 0) * Math.PI) / 180;
  for (let i = 0; i < lines; i++) {
    let a = r() * c.w;
    let b = r() * c.h;
    x.strokeStyle = rgba(tint, 0.04 + r() * 0.04);
    x.beginPath();
    x.moveTo(a, b);
    for (let s = 0; s < 24; s++) {
      const an = noise(a * 0.003, b * 0.003) * Math.PI * 2 + flow;
      a += Math.cos(an) * 8;
      b += Math.sin(an) * 8;
      x.lineTo(a, b);
    }
    x.stroke();
  }
  if (p.inkFrom && c.inkStrokes) {
    x.save();
    x.translate(c.w * (0.12 + r() * 0.3), c.h * (0.25 + r() * 0.3));
    x.scale(2.6, 2.6);
    x.globalAlpha = 0.045;
    x.strokeStyle = tint;
    x.lineCap = "round";
    x.lineWidth = 14;
    for (const st of normalize(decode(c.inkStrokes))) {
      x.beginPath();
      st.forEach((q, i) => {
        if (i) x.lineTo(q.x, q.y);
        else x.moveTo(q.x, q.y);
      });
      x.stroke();
    }
    x.restore();
  }
  grain(x, c, r);
});
