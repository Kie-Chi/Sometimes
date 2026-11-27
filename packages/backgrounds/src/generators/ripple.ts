import { fillPaper, glow, grain, rgba } from "../paint";
import { drawer } from "./drawer";

export default drawer("ripple@1", (x, p, c, r) => {
  const tint = p.tint ?? c.theme.muted;
  const [u, v] = p.center ?? [0.8, 0.85];
  const cx = u * c.w;
  const cy = v * c.h;
  const hours = c.hours ?? Array.from({ length: 24 }, () => 1);
  const max = Math.max(1, ...hours);
  const step = Math.hypot(c.w, c.h) / 26;
  fillPaper(x, c);
  hours.forEach((n, i) => {
    x.strokeStyle = rgba(tint, 0.05 + (n / max) * 0.16);
    x.lineWidth = 1 + (n / max) * 5;
    x.beginPath();
    x.arc(cx, cy, step * (i + 1), 0, Math.PI * 2);
    x.stroke();
  });
  glow(x, cx, cy, 500, tint, 0.12, c);
  grain(x, c, r);
});
