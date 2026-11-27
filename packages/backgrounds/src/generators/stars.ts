import { fillPaper, glow, grain, rgba } from "../paint";
import { drawer } from "./drawer";

export default drawer("stars@1", (x, p, c, r) => {
  const tint = p.tint ?? "#3b4a63";
  fillPaper(x, c);
  glow(x, c.w * 0.7, c.h * 0.25, c.w * 0.9, tint, 0.55, c);
  const n = c.contributors ?? 300;
  for (let i = 0; i < n; i++) {
    x.fillStyle = rgba(c.theme.ink, 0.15 + r() * 0.5);
    x.beginPath();
    x.arc(r() * c.w, r() * c.h, 0.4 + r() * 1.8, 0, Math.PI * 2);
    x.fill();
  }
  grain(x, c, r);
});
